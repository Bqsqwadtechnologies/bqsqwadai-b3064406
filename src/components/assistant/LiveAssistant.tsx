import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import {
  Camera,
  CameraOff,
  Eye,
  EyeOff,
  Flashlight,
  FlashlightOff,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  ScanText,
  Sparkles,
  Volume2,
  VolumeX,
  ZoomIn,
  Settings2,
  LayoutDashboard
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  startLiveCameraSession,
  tickLiveCameraSession,
  setLiveCameraQuality,
} from "@/lib/credits.functions";
import { assessCameraQuality } from "@/lib/vision.functions";
import {
  DEFAULT_CAMERA_QUALITY_POLICY,
  QUALITY_CAPTURE,
  qualityFromHeight,
  readConsent,
  type CameraQualityPolicy,
  type FrameMetrics,
} from "@/lib/camera-quality";
import { cancelSpeech } from "@/lib/speech";
import { VoiceSelect } from "@/components/voice/VoicePicker";
import { PresenterAvatar, type PresenterMode } from "@/components/camera/PresenterAvatar";
import { FloatingOrb, type OrbState } from "@/components/assistant/FloatingOrb";
import {
  floatingAsked,
  floatingCapability,
  floatingEnabled,
  markFloatingAsked,
  setFloatingEnabled,
} from "@/lib/floating-mode";
import { useCredits } from "@/lib/credits-context";
import {
  QUALITY_LABEL,
  QUALITY_LEVELS,
  formatCredits,
  type QualityLevel,
} from "@/lib/quality-pricing";
import { useVoiceEngine, type VoiceEngineState } from "@/hooks/use-voice-engine";
import {
  DEFAULT_VOICE_SETTINGS,
  readLocalVoiceSettings,
  writeLocalVoiceSettings,
  type VoiceSettings,
} from "@/lib/voice-settings";
import { LiveVoiceView } from "./LiveVoiceView";
import { LiveCameraView } from "./LiveCameraView";

type LiveMode = "voice" | "camera";
type Mode = "describe" | "watch" | "read" | "identify" | "navigate" | "ask";
type Status = "idle" | "listening" | "processing" | "speaking";

const MODES: Array<{ id: Mode; label: string; icon: typeof Eye; prompt: string }> = [
  { id: "describe", label: "Describe", icon: Eye, prompt: "Describe what you can see right now." },
  {
    id: "read",
    label: "Read text",
    icon: ScanText,
    prompt: "Read any text you can see, word for word.",
  },
  {
    id: "identify",
    label: "Identify",
    icon: Sparkles,
    prompt: "Identify the main object in view.",
  },
  {
    id: "navigate",
    label: "Guide me",
    icon: MapPin,
    prompt: "Guide me safely — tell me what is ahead and where I should move.",
  },
];

const TICK_SECONDS = 10;

/** Real video capture constraints per selected quality tier. */
const QUALITY_VIDEO = QUALITY_CAPTURE;
/** Captured frame max width sent to the AI, scaled with quality. */
const FRAME_WIDTH: Record<QualityLevel, number> = {
  standard: 1024,
  hd: 1280,
  "2k": 1536,
  "4k": 1792,
};
/** How often the live frame is sampled to keep scene tracking fresh (ms). */
const WATCH_INTERVAL_MS = 300;
/** Mean pixel change (0..1) that counts as "the camera moved to something new". */
const SCENE_CHANGE_DIFF = 0.1;
/** Frame must settle below this before tracking is considered stable again. */
const SCENE_SETTLE_DIFF = 0.045;

function formatClock(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const STATUS_LABEL: Record<Status, string> = {
  idle: "Idle",
  listening: "Listening",
  processing: "Processing",
  speaking: "Speaking",
};

const STATUS_COLOR: Record<Status, string> = {
  idle: "bg-muted-foreground",
  listening: "bg-emerald-400",
  processing: "bg-amber-400",
  speaking: "bg-neon",
};

/** Engine state -> the four visual states this screen has always shown. */
function toStatus(state: VoiceEngineState, muted: boolean): Status {
  switch (state) {
    case "listening":
    case "user_speaking":
    case "interrupted":
      return muted ? "idle" : "listening";
    case "processing":
    case "requesting_permission":
      return "processing";
    case "ai_speaking":
      return "speaking";
    default:
      return "idle";
  }
}

const PRESENTER_LABEL: Record<PresenterMode, string> = {
  camera: "Real camera",
  female: "AI female presenter",
  male: "AI male presenter",
  robot: "AI robot presenter",
  custom: "Custom uploaded avatar",
};

/** Voice auto-matched to the chosen presenter (custom keeps the user's pick). */
const PRESENTER_VOICE: Partial<Record<PresenterMode, string>> = {
  female: "aurora",
  male: "atlas",
  robot: "still",
};

/**
 * Live Camera is Live Voice with eyes: the exact same voice engine
 * (`useVoiceEngine`) drives both, so a camera session is a natural spoken
 * conversation where the current frame is attached to the turns that need it.
 */
export function LiveAssistant({ withCamera = true }: { withCamera?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement>(null);
  // Real-time scene tracking: low-res frame signature used to keep the model
  // looking at whatever is currently in view.
  const signatureRef = useRef<Float32Array | null>(null);
  const sceneMovingRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<string | null>(null);
  const unbilledRef = useRef(0);
  const billingRef = useRef(false);
  const activeRef = useRef(false);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const aiPausedRef = useRef(false);
  const qualityRef = useRef<QualityLevel>("standard");
  // Smart Camera: last measured frame metrics, pending permission request and
  // the moment of the last suggestion (so the assistant never nags).
  const metricsRef = useRef<FrameMetrics | null>(null);
  const motionRef = useRef(0);
  const pendingUpgradeRef = useRef<QualityLevel | null>(null);
  const lastAskedAtRef = useRef(0);
  const switchingRef = useRef(false);
  // TTS playback amplitude, used only to lip-sync the presenter avatar.
  const presenterLevelRef = useRef(0);

  const [liveMode, setLiveMode] = useState<LiveMode>(withCamera ? "camera" : "voice");
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [voiceOn, setVoiceOn] = useState(true);
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [level, setLevel] = useState(0);
  const [question, setQuestion] = useState("");
  const [credits, setCredits] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [spent, setSpent] = useState(0);
  const [perSecond, setPerSecond] = useState(1);
  const [maxMinutes, setMaxMinutes] = useState(30);
  const [micSupported, setMicSupported] = useState(true);
  // While a session is live the overlay text/controls collapse away by default.
  const [showChrome, setShowChrome] = useState(true);
  const [quality, setQuality] = useState<QualityLevel>("standard");
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [zoomCaps, setZoomCaps] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [aiPaused, setAiPaused] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [presenterMode, setPresenterMode] = useState<PresenterMode>("camera");
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [avatarConsent, setAvatarConsent] = useState(false);
  const [smartMode, setSmartMode] = useState(true);
  const [policy, setPolicy] = useState<CameraQualityPolicy>(DEFAULT_CAMERA_QUALITY_POLICY);
  const [pendingUpgrade, setPendingUpgrade] = useState<QualityLevel | null>(null);
  // Small floating assistant: opt-in, and only ever entered by the user.
  const [minimized, setMinimized] = useState(false);
  const [askFloating, setAskFloating] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const {
    total: accountCredits,
    ensureCredits,
    openUpgrade,
    refresh: refreshCredits,
  } = useCredits();

  useEffect(() => {
    setMicSupported(
      typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
    );
    setVoiceSettings(readLocalVoiceSettings());
  }, []);

  /* ---------------- frame capture ---------------- */

  const captureFrame = useCallback((): string | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return null;
    const maxWidth = FRAME_WIDTH[qualityRef.current] ?? 1024;
    const width = Math.min(video.videoWidth, maxWidth);
    const scale = width / video.videoWidth;
    canvas.width = width;
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const jpegQuality = qualityRef.current === "standard" ? 0.7 : 0.85;
    return canvas.toDataURL("image/jpeg", jpegQuality);
  }, []);

  /* ---------------- the shared voice engine ---------------- */

  // The presenter voice wins while an AI presenter is on screen; otherwise the
  // user's saved voice is used, exactly as chosen in Settings.
  const engineSettings = useMemo<VoiceSettings>(
    () => ({
      ...voiceSettings,
      voiceId: PRESENTER_VOICE[presenterMode] ?? voiceSettings.voiceId,
    }),
    [voiceSettings, presenterMode],
  );

  const voice = useVoiceEngine({
    settings: engineSettings,
    voiceOut: voiceOn,
    getExternalStream: () => streamRef.current,
    getFrame: withCamera ? captureFrame : undefined,
    getIdToken: async () => {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("You are signed out.");
      return current.getIdToken();
    },
    onSpeechLevel: (value) => {
      presenterLevelRef.current = value;
    },
    onTurn: (spoken, answer) => {
      void handleTurnRef.current(spoken, answer);
    },
    onError: (message) => toast.error(message),
  });

  const status = toStatus(voice.state, voice.muted);
  const micOn = !voice.muted;

  // Mirror the engine's live mic level into the waveform meter.
  useEffect(() => {
    if (!active) {
      setLevel(0);
      return;
    }
    const interval = window.setInterval(() => setLevel(voice.level.current), 90);
    return () => window.clearInterval(interval);
  }, [active, voice.level]);

  /* ---------------- teardown ---------------- */

  const stopEverything = useCallback(() => {
    activeRef.current = false;
    voice.stop();
    cancelSpeech();
    const track = videoTrackRef.current;
    if (track) {
      try {
        track.applyConstraints({
          advanced: [{ torch: false } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        /* ignore */
      }
    }
    videoTrackRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
    setLevel(0);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomCaps(null);
    setAiPaused(false);
    aiPausedRef.current = false;
    presenterLevelRef.current = 0;
  }, [voice]);

  const stopRef = useRef(stopEverything);
  stopRef.current = stopEverything;
  useEffect(() => () => stopRef.current(), []);

  // Custom avatar images are held only as an in-memory object URL for this
  // session — never uploaded or persisted anywhere — and are released on unmount.
  useEffect(
    () => () => {
      if (customAvatarUrl) URL.revokeObjectURL(customAvatarUrl);
    },
    [customAvatarUrl],
  );

  /* ---------------- billing (camera sessions only) ---------------- */

  const flushBilling = useCallback(async (end = false) => {
    const sessionId = sessionRef.current;
    const seconds = unbilledRef.current;
    if (!sessionId || billingRef.current || (seconds < 1 && !end)) return;
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    billingRef.current = true;
    unbilledRef.current = 0;
    try {
      const idToken = await current.getIdToken();
      const result = await tickLiveCameraSession({
        data: { idToken, sessionId, seconds: Math.max(1, seconds), end },
      });
      setCredits(result.balance.total);
      setSpent((prev) => prev + result.charged);
      if (result.exhausted) {
        toast.error("Credits exhausted — Live Camera stopped. Top up to continue.");
        sessionRef.current = null;
        stopRef.current();
      } else if (result.balance.total <= result.perSecond * 60) {
        toast.warning(
          `Low credits: ${result.balance.total} left (about ${Math.floor(result.balance.total / Math.max(1, result.perSecond))}s of camera time).`,
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Billing failed — session stopped.");
      sessionRef.current = null;
      stopRef.current();
    } finally {
      billingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!withCamera || !active) return;
    const interval = window.setInterval(() => {
      // Stop charging immediately whenever AI processing is paused.
      if (aiPausedRef.current) return;
      unbilledRef.current += 1;
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= maxMinutes * 60) {
          toast.info("Maximum session length reached — camera stopped.");
          void flushBilling(true);
          stopRef.current();
        }
        return next;
      });
      if (unbilledRef.current >= TICK_SECONDS) void flushBilling(false);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [withCamera, active, maxMinutes, flushBilling]);

  /* ---------------- real-time scene tracking ---------------- */

  /** Low-res grayscale signature of the current frame, for change detection. */
  const sampleSignature = useCallback((): Float32Array | null => {
    const video = videoRef.current;
    const canvas = sampleCanvasRef.current;
    if (!video || !canvas || !video.videoWidth) return null;
    canvas.width = 32;
    canvas.height = 24;
    const ctx = canvas.getContext("2d", { willReadFrequently: true } as never);
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, 32, 24);
    const { data } = ctx.getImageData(0, 0, 32, 24);
    const out = new Float32Array(32 * 24);
    for (let i = 0; i < out.length; i += 1) {
      const p = i * 4;
      out[i] = (data[p]! * 0.299 + data[p + 1]! * 0.587 + data[p + 2]! * 0.114) / 255;
    }
    return out;
  }, []);

  useEffect(() => {
    if (!withCamera || !active) return;
    signatureRef.current = null;
    sceneMovingRef.current = false;
    const interval = window.setInterval(() => {
      const next = sampleSignature();
      if (!next) return;
      const prev = signatureRef.current;
      signatureRef.current = next;
      if (!prev) return;
      let sum = 0;
      for (let i = 0; i < next.length; i += 1) sum += Math.abs(next[i]! - prev[i]!);
      const diff = sum / next.length;
      motionRef.current = diff;
      if (diff > SCENE_CHANGE_DIFF) {
        sceneMovingRef.current = true;
        return;
      }
      if (sceneMovingRef.current && diff < SCENE_SETTLE_DIFF) sceneMovingRef.current = false;
    }, WATCH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [withCamera, active, sampleSignature]);

  /* ---------------- Smart Camera: measure, ask, switch ---------------- */

  /**
   * Measures how usable the live frame is: mean brightness, mean gradient
   * (a clarity/blur proxy), current capture size and the highest capture size
   * this camera reports. These are objective numbers — the server decides what
   * they mean and what a higher quality would cost.
   */
  const measureFrame = useCallback((): FrameMetrics | null => {
    const video = videoRef.current;
    const canvas = sampleCanvasRef.current;
    const track = videoTrackRef.current;
    if (!video || !canvas || !video.videoWidth) return null;
    const W = 160;
    const H = 120;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true } as never);
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, W, H);
    const { data } = ctx.getImageData(0, 0, W, H);
    const luma = new Float32Array(W * H);
    let sum = 0;
    for (let i = 0; i < luma.length; i += 1) {
      const p = i * 4;
      const value = (data[p]! * 0.299 + data[p + 1]! * 0.587 + data[p + 2]! * 0.114) / 255;
      luma[i] = value;
      sum += value;
    }
    let gradient = 0;
    let count = 0;
    for (let y = 1; y < H - 1; y += 1) {
      for (let x = 1; x < W - 1; x += 1) {
        const i = y * W + x;
        gradient += Math.abs(luma[i]! - luma[i + 1]!) + Math.abs(luma[i]! - luma[i + W]!);
        count += 2;
      }
    }
    const settings = track?.getSettings?.() ?? {};
    const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities;
    const width = Number(settings.width) || video.videoWidth;
    const height = Number(settings.height) || video.videoHeight;
    const metrics: FrameMetrics = {
      sharpness: count ? gradient / count : 0,
      brightness: sum / luma.length,
      motion: motionRef.current,
      width,
      height,
      maxWidth: Number(caps.width?.max) || width,
      maxHeight: Number(caps.height?.max) || height,
    };
    metricsRef.current = metrics;
    return metrics;
  }, []);

  /**
   * Actually reconfigures the camera hardware for the approved quality.
   * Tries the live track first (no interruption), then re-opens the camera and
   * swaps the video track into the SAME stream so the microphone, the voice
   * engine and the billing session all keep running untouched.
   */
  const applyQuality = useCallback(
    async (target: QualityLevel): Promise<QualityLevel | null> => {
      const stream = streamRef.current;
      const track = videoTrackRef.current;
      if (!stream || !track) return null;
      const dims = QUALITY_VIDEO[target];
      switchingRef.current = true;
      try {
        try {
          await track.applyConstraints({
            width: { ideal: dims.width },
            height: { ideal: dims.height },
          });
        } catch {
          /* fall through to re-opening the camera */
        }
        let achieved = Number(track.getSettings?.().height) || 0;
        if (achieved < dims.height * 0.9) {
          const fresh = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: facing,
              width: { ideal: dims.width },
              height: { ideal: dims.height },
            },
          });
          const next = fresh.getVideoTracks()[0];
          if (next) {
            track.stop();
            stream.removeTrack(track);
            stream.addTrack(next);
            videoTrackRef.current = next;
            next.onended = () => {
              toast.error("Camera track ended unexpectedly — session stopped.");
              stopRef.current();
            };
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              await videoRef.current.play().catch(() => undefined);
            }
            try {
              const caps = next.getCapabilities?.() as
                | (MediaTrackCapabilities & {
                    torch?: boolean;
                    zoom?: { min: number; max: number; step: number };
                  })
                | undefined;
              setTorchSupported(Boolean(caps?.torch));
              setTorchOn(false);
              if (caps?.zoom) {
                setZoomCaps({
                  min: caps.zoom.min,
                  max: caps.zoom.max,
                  step: caps.zoom.step || 0.1,
                });
                setZoom(1);
              } else {
                setZoomCaps(null);
              }
            } catch {
              setTorchSupported(false);
              setZoomCaps(null);
            }
            achieved = Number(next.getSettings?.().height) || achieved;
          }
        }

        // The server has the final word on both the tier and the price.
        const current = getFirebaseAuth().currentUser;
        const sessionId = sessionRef.current;
        if (!current || !sessionId) return null;
        const idToken = await current.getIdToken();
        const result = await setLiveCameraQuality({
          data: { idToken, sessionId, quality: target, achievedHeight: Math.round(achieved) },
        });
        qualityRef.current = result.quality;
        setQuality(result.quality);
        setPerSecond(result.perSecond);
        setCredits(result.balance.total);
        return result.quality;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "That quality could not be applied on this device.",
        );
        return null;
      } finally {
        switchingRef.current = false;
      }
    },
    [facing],
  );

  /** Confirms an approved upgrade out loud and tells the user the new rate. */
  const confirmUpgrade = useCallback(
    async (target: QualityLevel) => {
      const applied = await applyQuality(target);
      if (!applied) {
        setNotice("I could not switch quality on this device, so I am staying as we are.");
        return;
      }
      if (applied !== target) {
        setNotice(
          `This camera tops out at ${QUALITY_LABEL[applied]}, so I switched to that instead.`,
        );
      } else {
        setNotice(`Switched to ${QUALITY_LABEL[applied]}.`);
      }
      voice.sendText(
        `You just switched the camera to ${QUALITY_LABEL[applied]}. In one short sentence, confirm the new quality is active and answer my last question again now that you can see more detail.`,
      );
    },
    [applyQuality, voice],
  );

  /**
   * After every spoken exchange: first honour a pending permission question,
   * otherwise ask the server whether a higher quality would genuinely help.
   */
  const handleTurn = useCallback(
    async (spoken: string, answer: string) => {
      if (!withCamera || !activeRef.current) return;

      const pending = pendingUpgradeRef.current;
      if (pending) {
        const consent = readConsent(spoken);
        if (consent === "yes") {
          pendingUpgradeRef.current = null;
          setPendingUpgrade(null);
          await confirmUpgrade(pending);
          return;
        }
        if (consent === "no") {
          pendingUpgradeRef.current = null;
          setPendingUpgrade(null);
          setNotice("Staying on the current quality — just say the word if you change your mind.");
          return;
        }
        return; // unclear: leave the question open, do not switch anything
      }

      if (!smartMode || !policy.smartEnabled || switchingRef.current) return;
      if (Date.now() - lastAskedAtRef.current < policy.cooldownSeconds * 1000) return;

      const metrics = measureFrame();
      if (!metrics) return;
      try {
        const current = getFirebaseAuth().currentUser;
        const sessionId = sessionRef.current;
        if (!current || !sessionId) return;
        const idToken = await current.getIdToken();
        const verdict = await assessCameraQuality({
          data: {
            idToken,
            sessionId,
            currentQuality: qualityRef.current,
            metrics,
            question: spoken.slice(0, 500),
            answer: answer.slice(0, 2000),
          },
        });
        if (!activeRef.current) return;
        if (!verdict.recommend) {
          if (verdict.message) setNotice(verdict.message);
          return;
        }
        lastAskedAtRef.current = Date.now();
        if (!policy.askBeforeUpgrade) {
          await confirmUpgrade(verdict.target as QualityLevel);
          return;
        }
        pendingUpgradeRef.current = verdict.target as QualityLevel;
        setPendingUpgrade(verdict.target as QualityLevel);
        setNotice(verdict.question);
        // Asked in the conversation itself, so the user can simply say yes.
        voice.sendText(
          `Ask me exactly this, word for word, and nothing else: "${verdict.question}"`,
        );
      } catch {
        /* quality coaching is best-effort and never interrupts the session */
      }
    },
    [withCamera, smartMode, policy, measureFrame, confirmUpgrade, voice],
  );

  const handleTurnRef = useRef(handleTurn);
  handleTurnRef.current = handleTurn;

  /* ---------------- session start / end ---------------- */

  const start = useCallback(
    async (mode: "user" | "environment") => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        toast.error("This browser does not support camera or microphone access.");
        return;
      }
      if (withCamera && !ensureCredits(1)) return;
      setStarting(true);
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) throw new Error("You are signed out.");
        if (withCamera && !sessionRef.current) {
          const idToken = await current.getIdToken();
          try {
            const session = await startLiveCameraSession({ data: { idToken, quality } });
            sessionRef.current = session.sessionId;
            setPerSecond(session.perSecond);
            setPolicy(session.policy);
            setQuality(session.quality);
            qualityRef.current = session.quality;
            pendingUpgradeRef.current = null;
            setPendingUpgrade(null);
            lastAskedAtRef.current = 0;
            setCredits(session.balance.total);
            setMaxMinutes(session.maxSessionMinutes);
            setElapsed(0);
            setSpent(0);
            unbilledRef.current = 0;
          } catch (error) {
            openUpgrade(
              error instanceof Error ? error.message : "You need credits to start Live Camera.",
            );
            setStarting(false);
            return;
          }
        }
        // The session's server-clamped quality wins over the local selector.
        const activeQuality = qualityRef.current;
        // One stream carries mic + camera; the voice engine shares it, so the
        // microphone is opened exactly once per session.
        voice.stop();
        streamRef.current?.getTracks().forEach((track) => track.stop());
        const dims = QUALITY_VIDEO[activeQuality];
        const stream = await navigator.mediaDevices.getUserMedia({
          video: liveMode === "camera"
            ? { facingMode: mode, width: { ideal: dims.width }, height: { ideal: dims.height } }
            : false,
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        streamRef.current = stream;
        if (withCamera && videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        const videoTrack = withCamera ? (stream.getVideoTracks()[0] ?? null) : null;
        videoTrackRef.current = videoTrack;
        if (videoTrack) {
          videoTrack.onended = () => {
            toast.error("Camera track ended unexpectedly — session stopped.");
            void end();
          };
          try {
            const caps = videoTrack.getCapabilities?.() as
              | (MediaTrackCapabilities & {
                  torch?: boolean;
                  zoom?: { min: number; max: number; step: number };
                })
              | undefined;
            setTorchSupported(Boolean(caps?.torch));
            setTorchOn(false);
            if (caps?.zoom) {
              const z = caps.zoom as unknown as { min: number; max: number; step: number };
              setZoomCaps({ min: z.min, max: z.max, step: z.step || 0.1 });
              setZoom(1);
            } else {
              setZoomCaps(null);
            }
          } catch {
            setTorchSupported(false);
            setZoomCaps(null);
          }
        }
        setFacing(mode);
        setActive(true);
        activeRef.current = true;
        setAiPaused(false);
        aiPausedRef.current = false;
        // Go flat: hide every overlay so only the credit counter stays visible.
        setShowChrome(false);
        // The session starts silent and simply listens — the assistant only
        // answers once the user actually says something.
        const started = await voice.start();
        if (!started) {
          stopRef.current();
          return;
        }
        trackEvent(withCamera ? "camera_started" : "voice_started", {
          surface: withCamera ? "live_camera" : "live_voice",
        });
        void refreshCredits();
      } catch (error) {
        const name = error instanceof DOMException ? error.name : "";
        toast.error(
          name === "NotAllowedError"
            ? "Camera or microphone permission was blocked. Allow access in your browser settings."
            : error instanceof Error
              ? error.message
              : "Could not start the live assistant on this device.",
        );
      } finally {
        setStarting(false);
      }
    },
    [withCamera, quality, ensureCredits, openUpgrade, refreshCredits, voice],
  );

  const end = useCallback(async () => {
    if (withCamera) await flushBilling(true);
    trackEvent(withCamera ? "camera_stopped" : "voice_completed", {
      surface: withCamera ? "live_camera" : "live_voice",
    });
    sessionRef.current = null;
    voice.clearConversation();
    setShowChrome(true);
    stopRef.current();
  }, [withCamera, flushBilling, voice]);

  const toggleMic = () => {
    if (!activeRef.current) return;
    voice.toggleMute();
  };

  /** Mode buttons simply ask the question out loud for the user. */
  const runTurn = useCallback(
    (mode: Mode) => {
      const preset = MODES.find((m) => m.id === mode);
      voice.sendText(preset?.prompt ?? "Describe what you can see right now.");
    },
    [voice],
  );

  const askTyped = useCallback(
    (text: string) => {
      voice.sendText(text);
    },
    [voice],
  );

  const toggleTorch = useCallback(async () => {
    const track = videoTrackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      toast.error("This camera does not support the flashlight.");
      setTorchSupported(false);
    }
  }, [torchOn]);

  const changeZoom = useCallback(async (value: number) => {
    const track = videoTrackRef.current;
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: value } as unknown as MediaTrackConstraintSet],
      });
      setZoom(value);
    } catch {
      /* zoom not supported mid-stream on some devices */
    }
  }, []);

  const toggleAiPaused = useCallback(() => {
    const next = !aiPausedRef.current;
    aiPausedRef.current = next;
    setAiPaused(next);
    if (next) {
      voice.interrupt();
      if (!voice.muted) voice.toggleMute();
      toast.info("AI camera processing paused — billing paused too.");
    } else if (activeRef.current && voice.muted) {
      voice.toggleMute();
    }
  }, [voice]);

  /* ---------------- UI ---------------- */

  // "Flat" mode: session live with every overlay hidden except the credit meter.
  const flat = active && !showChrome;

  // The orb shows exactly one honest state at a glance.
  const orbState: OrbState = !active
    ? "idle"
    : voice.state === "error"
      ? "error"
      : status === "processing"
        ? "thinking"
        : status === "speaking"
          ? "speaking"
          : micOn
            ? "listening"
            : "idle";

  return (
    <>
      {minimized && (
        <FloatingOrb
          state={orbState}
          micOn={micOn}
          getLevel={() => (status === "speaking" ? presenterLevelRef.current : level)}
          onExpand={() => setMinimized(false)}
          onToggleMic={() => voice.toggleMute()}
          onClose={() => {
            setMinimized(false);
            stopEverything();
          }}
        />
      )}

      {askFloating && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-border/60 bg-background p-5 text-sm">
            <h2 className="text-base font-semibold">Enable the floating assistant?</h2>
            <p className="text-muted-foreground">
              BQ Sqwad AI shrinks into a small movable orb so you can keep the conversation going
              while you use the rest of the app. Your microphone stays on only while the session is
              live, and you can close the orb at any time.
            </p>
            <p className="text-xs text-muted-foreground">{floatingCapability().explanation}</p>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  markFloatingAsked();
                  setAskFloating(false);
                }}
              >
                Not now
              </Button>
              <Button
                variant="hero"
                size="sm"
                onClick={() => {
                  markFloatingAsked();
                  setFloatingEnabled(true);
                  setVoiceSettings((prev) => ({ ...prev, floating: true }));
                  setAskFloating(false);
                  setMinimized(true);
                }}
              >
                Enable floating
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* The session stays mounted while minimized so the camera feed, the mic
          and playback are never interrupted by shrinking the assistant. */}
      <div
        className={`relative flex h-[calc(100dvh-4rem)] w-full flex-col overflow-hidden bg-black ${
          minimized ? "pointer-events-none fixed inset-0 -z-10 opacity-0" : ""
        }`}
        aria-hidden={minimized}
      >
      {withCamera ? (
        <>
          <video
            ref={videoRef}
            playsInline
            muted
            onClick={() => active && setShowChrome((v) => !v)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
              active && presenterMode === "camera" ? "opacity-100" : "opacity-0"
            }`}
          />
          {/* The camera keeps capturing frames for AI vision even when a
              presenter avatar is shown instead of the raw feed. */}
          {presenterMode !== "camera" && (
            <div onClick={() => active && setShowChrome((v) => !v)} className="absolute inset-0">
              <PresenterAvatar
                mode={presenterMode}
                active={active && status === "speaking"}
                getLevel={() => presenterLevelRef.current}
                customImageUrl={customAvatarUrl}
              />
            </div>
          )}
        </>
      ) : (
        <div
          onClick={() => active && setShowChrome((v) => !v)}
          className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,hsl(var(--neon)/0.25),transparent_60%)]"
        />
      )}

      {/* top status bar */}
      <div className="relative z-10 flex flex-wrap items-center gap-2 p-3 sm:p-4">
        {!flat && (
          <span className="flex items-center gap-2 rounded-full border border-border/60 bg-background/70 px-3 py-1.5 text-xs backdrop-blur-md">
            <span
              className={`size-2 rounded-full ${active ? STATUS_COLOR[status] : "bg-muted-foreground"} ${status === "listening" || status === "speaking" ? "animate-pulse" : ""}`}
            />
            {active
              ? withCamera
                ? `Camera active · ${STATUS_LABEL[status]}`
                : STATUS_LABEL[status]
              : "Not started"}
          </span>
        )}
        {active && !flat && (
          <span className="rounded-full border border-border/60 bg-background/70 px-3 py-1.5 text-xs backdrop-blur-md">
            {withCamera ? formatClock(elapsed) : "Live"}
          </span>
        )}
        {withCamera && credits !== null && (
          <span className="rounded-full border border-border/60 bg-background/70 px-3 py-1.5 text-xs backdrop-blur-md">
            {formatCredits(credits)} left · {formatCredits(spent)} spent{" "}
            {active && !aiPaused ? `· ${formatCredits(perSecond)}/s` : "· paused"}
          </span>
        )}
        {active && (
          <button
            type="button"
            onClick={() => setShowChrome((v) => !v)}
            aria-label={flat ? "Show controls" : "Hide controls"}
            className="ml-auto grid size-8 place-items-center rounded-full border border-border/60 bg-background/70 text-muted-foreground backdrop-blur-md"
          >
            {flat ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          </button>
        )}
        {active && (
          <button
            type="button"
            onClick={() => {
              if (floatingEnabled()) setMinimized(true);
              else setAskFloating(true);
            }}
            aria-label="Minimize into floating assistant"
            className={`grid size-8 place-items-center rounded-full border border-border/60 bg-background/70 text-muted-foreground backdrop-blur-md ${floatingAsked() ? "" : "ring-1 ring-neon/40"}`}
          >
            <Minimize2 className="size-4" />
          </button>
        )}
        {active && micOn && !flat && (
          <span className="flex h-6 items-end gap-[3px] rounded-full border border-border/60 bg-background/70 px-3 backdrop-blur-md">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="w-[3px] rounded-full bg-neon transition-all duration-100"
                style={{
                  height: `${Math.max(3, Math.min(16, level * 22 * (i % 2 ? 0.7 : 1) + 3))}px`,
                }}
              />
            ))}
          </span>
        )}
      </div>

      {/* transcript / answer overlay */}
      <div className="relative z-10 mt-auto space-y-2 p-3 sm:p-4">
        {!flat && voice.transcript && (
          <p className="mx-auto max-w-3xl rounded-2xl border border-border/50 bg-background/60 px-4 py-2 text-sm text-muted-foreground backdrop-blur-md">
            <span className="text-neon">You:</span> {voice.transcript}
          </p>
        )}
        {!flat && voiceSettings.captions && (voice.answer || status === "processing") && (
          <div className="mx-auto max-w-3xl rounded-2xl border border-neon/30 bg-background/75 px-4 py-3 text-sm leading-relaxed shadow-[0_0_40px_hsl(var(--neon)/0.15)] backdrop-blur-xl">
            {status === "processing" && !voice.answer ? (
              <span className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-neon" /> Thinking...
              </span>
            ) : (
              <p className="whitespace-pre-wrap">{voice.answer}</p>
            )}
          </div>
        )}

        {!active && (
          <div className="mx-auto max-w-md rounded-2xl border border-border/50 bg-background/70 p-4 text-center text-xs text-muted-foreground backdrop-blur-md">
            {withCamera
              ? "Camera and microphone stay on your device. Frames and your spoken question are sent securely to BQ Sqwad AI only while a session is live."
              : "Your microphone is used only while the live voice session is running."}
            {!micSupported && (
              <span className="mt-2 block text-amber-400">
                Live microphone access is not supported in this browser — you can still type your
                question.
              </span>
            )}
          </div>
        )}

        {/* controls */}
        <div
          className={`mx-auto ${flat ? "hidden" : "flex"} max-w-3xl flex-wrap items-center justify-center gap-2 rounded-2xl border border-border/50 bg-background/70 p-2 backdrop-blur-xl`}
        >
          {active ? (
            <Button variant="silver" size="sm" onClick={() => void end()}>
              {withCamera ? (
                <CameraOff className="mr-2 size-4" />
              ) : (
                <MicOff className="mr-2 size-4" />
              )}
              {withCamera ? "End camera" : "End session"}
            </Button>
          ) : (
            <Button variant="hero" size="sm" onClick={() => void start(facing)} disabled={starting}>
              {starting ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : withCamera ? (
                <Camera className="mr-2 size-4" />
              ) : (
                <Mic className="mr-2 size-4" />
              )}
              {withCamera ? "Start camera" : "Start talking"}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={toggleMic} disabled={!active}>
            {micOn ? <Mic className="mr-2 size-4" /> : <MicOff className="mr-2 size-4" />}
            {micOn ? "Mic on" : "Mic off"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setVoiceOn((v) => !v);
              voice.interrupt();
            }}
          >
            {voiceOn ? <Volume2 className="mr-2 size-4" /> : <VolumeX className="mr-2 size-4" />}
            {voiceOn ? "Voice on" : "Voice off"}
          </Button>
          {withCamera && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void start(facing === "user" ? "environment" : "user")}
              disabled={!active || starting}
            >
              <RefreshCw className="mr-2 size-4" />
              Flip
            </Button>
          )}
          {withCamera && torchSupported && (
            <Button variant="ghost" size="sm" onClick={() => void toggleTorch()} disabled={!active}>
              {torchOn ? (
                <FlashlightOff className="mr-2 size-4" />
              ) : (
                <Flashlight className="mr-2 size-4" />
              )}
              {torchOn ? "Torch off" : "Torch on"}
            </Button>
          )}
          {withCamera && (
            <Button variant="ghost" size="sm" onClick={toggleAiPaused} disabled={!active}>
              {aiPaused ? <Play className="mr-2 size-4" /> : <Pause className="mr-2 size-4" />}
              {aiPaused ? "Resume AI" : "Pause AI"}
            </Button>
          )}
        </div>

        {withCamera && pendingUpgrade && !flat && (
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-2 rounded-xl border border-neon/40 bg-neon/10 px-3 py-2 text-center text-xs">
            <span>
              Switch to {QUALITY_LABEL[pendingUpgrade]} for a clearer view? Say “yes” or use the
              buttons.
            </span>
            <Button
              size="sm"
              variant="hero"
              onClick={() => {
                const target = pendingUpgrade;
                pendingUpgradeRef.current = null;
                setPendingUpgrade(null);
                void confirmUpgrade(target);
              }}
            >
              Yes, switch
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                pendingUpgradeRef.current = null;
                setPendingUpgrade(null);
                setNotice("Staying on the current quality.");
              }}
            >
              No, keep it
            </Button>
          </div>
        )}

        {notice && !flat && (
          <p className="mx-auto max-w-3xl rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-center text-xs text-amber-300">
            {notice}
          </p>
        )}

        {withCamera && !flat && (
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Presenter
              <select
                value={presenterMode}
                onChange={(event) => {
                  const next = event.target.value as PresenterMode;
                  if (next === "custom" && !avatarConsent) {
                    toast.error(
                      "Please confirm you own or have permission to use the uploaded face first.",
                    );
                    return;
                  }
                  setPresenterMode(next);
                }}
                className="rounded-md border border-border/60 bg-background/70 px-2 py-1 text-xs text-foreground backdrop-blur-md"
              >
                {(Object.keys(PRESENTER_LABEL) as PresenterMode[]).map((id) => (
                  <option key={id} value={id}>
                    {PRESENTER_LABEL[id]}
                  </option>
                ))}
              </select>
            </label>
            {presenterMode === "custom" && (
              <label className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={avatarConsent}
                    onChange={(event) => setAvatarConsent(event.target.checked)}
                  />
                  I only upload faces I own or have permission to use
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!avatarConsent}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    if (customAvatarUrl) URL.revokeObjectURL(customAvatarUrl);
                    setCustomAvatarUrl(URL.createObjectURL(file));
                  }}
                  className="text-xs text-muted-foreground file:mr-2 file:rounded-md file:border-0 file:bg-background/70 file:px-2 file:py-1"
                />
              </label>
            )}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Quality
              <select
                value={quality}
                onChange={(event) => {
                  const next = event.target.value as QualityLevel;
                  if (active) {
                    // Live change: the camera hardware is reconfigured and the
                    // server re-prices the session before anything is billed.
                    void confirmUpgrade(next);
                    return;
                  }
                  setQuality(next);
                  qualityRef.current = next;
                }}
                className="rounded-md border border-border/60 bg-background/70 px-2 py-1 text-xs text-foreground backdrop-blur-md"
              >
                {QUALITY_LEVELS.map((q) => (
                  <option key={q} value={q}>
                    {QUALITY_LABEL[q]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={smartMode && policy.smartEnabled}
                disabled={!policy.smartEnabled}
                onChange={(event) => {
                  setSmartMode(event.target.checked);
                  if (!event.target.checked) {
                    pendingUpgradeRef.current = null;
                    setPendingUpgrade(null);
                  }
                }}
              />
              Smart Camera mode
            </label>
            {active && zoomCaps && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <ZoomIn className="size-3.5" />
                <input
                  type="range"
                  min={zoomCaps.min}
                  max={zoomCaps.max}
                  step={zoomCaps.step}
                  value={zoom}
                  onChange={(event) => void changeZoom(Number(event.target.value))}
                  className="w-24"
                />
              </label>
            )}
            {accountCredits !== null && !active && (
              <span className="text-xs text-muted-foreground">
                Available: {formatCredits(accountCredits)} credits
              </span>
            )}
          </div>
        )}

        {voiceOn && !flat && (
          <div className="mx-auto w-full max-w-sm">
            <VoiceSelect
              value={voiceSettings.voiceId}
              onChange={(next) => {
                setVoiceSettings((prev) => ({ ...prev, voiceId: next }));
                writeLocalVoiceSettings({ voiceId: next });
                voice.interrupt();
              }}
              label="AI voice"
            />
          </div>
        )}

        {withCamera && !flat && (
          <div className="mx-auto flex max-w-3xl flex-wrap justify-center gap-2">
            {MODES.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                variant="silver"
                size="sm"
                disabled={!active || status === "processing"}
                onClick={() => runTurn(id)}
              >
                <Icon className="mr-2 size-4" />
                {label}
              </Button>
            ))}
          </div>
        )}

        <form
          className={`mx-auto ${flat ? "hidden" : "flex"} max-w-3xl gap-2`}
          onSubmit={(event) => {
            event.preventDefault();
            const text = question.trim();
            if (!text) return;
            setQuestion("");
            askTyped(text);
          }}
        >
          <Input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={
              active ? "Just speak — or type your question here..." : "Start the session to talk"
            }
            aria-label="Ask your assistant"
            className="bg-background/70 backdrop-blur-md"
          />
          <Button
            type="submit"
            variant="hero"
            size="sm"
            disabled={!active || status === "processing"}
          >
            Ask
          </Button>
        </form>

        {withCamera && !flat && (
          <p className="mx-auto max-w-3xl text-center text-[11px] text-muted-foreground">
            Billed at {formatCredits(perSecond)} credit{perSecond === 1 ? "" : "s"} per second (
            {QUALITY_LABEL[quality]}) while AI processing is active — pausing stops billing
            instantly.{" "}
            <Link to="/credits" className="text-neon underline">
              Top up credits
            </Link>
          </p>
        )}
      </div>

      <canvas ref={canvasRef} className="hidden" />
      <canvas ref={sampleCanvasRef} className="hidden" />
      </div>
    </>
  );
}
