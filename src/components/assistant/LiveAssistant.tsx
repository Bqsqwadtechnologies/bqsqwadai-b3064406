import { useCallback, useEffect, useRef, useState } from "react";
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
  Pause,
  Play,
  RefreshCw,
  ScanText,
  Sparkles,
  Volume2,
  VolumeX,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { analyzeCameraFrame, askVoiceAssistant } from "@/lib/vision.functions";
import { startLiveCameraSession, tickLiveCameraSession } from "@/lib/credits.functions";
import {
  cancelSpeech,
  createRecognition,
  createVoiceMeter,
  MIC_CONSTRAINTS,
  speakText,
  speechSupported,
} from "@/lib/speech";
import { VoiceSelect } from "@/components/voice/VoicePicker";
import { PresenterAvatar, type PresenterMode } from "@/components/camera/PresenterAvatar";
import { applyVoicePreference, writeLocalVoice } from "@/lib/voice-preference";
import { DEFAULT_VOICE_ID } from "@/lib/voices";
import { useCredits } from "@/lib/credits-context";
import {
  QUALITY_LABEL,
  QUALITY_LEVELS,
  formatCredits,
  type QualityLevel,
} from "@/lib/quality-pricing";

type Mode = "describe" | "watch" | "read" | "identify" | "navigate" | "ask";
type Status = "idle" | "listening" | "processing" | "speaking";

const MODES: Array<{ id: Mode; label: string; icon: typeof Eye }> = [
  { id: "describe", label: "Describe", icon: Eye },
  { id: "read", label: "Read text", icon: ScanText },
  { id: "identify", label: "Identify", icon: Sparkles },
  { id: "navigate", label: "Guide me", icon: MapPin },
];

const TICK_SECONDS = 10;

/** Real video capture constraints per selected quality tier. */
const QUALITY_VIDEO: Record<QualityLevel, { width: number; height: number }> = {
  standard: { width: 1280, height: 720 },
  hd: { width: 1920, height: 1080 },
  "2k": { width: 2560, height: 1440 },
  "4k": { width: 3840, height: 2160 },
};
/** Captured frame max width sent to the AI, scaled with quality. */
const FRAME_WIDTH: Record<QualityLevel, number> = {
  standard: 1024,
  hd: 1280,
  "2k": 1536,
  "4k": 1792,
};
/** Non-fatal backoff after repeated vision failures (429 / 5xx-like errors). */
const BACKOFF_MS = [4000, 10000, 20000];

/** Spoken commands that silence the assistant mid-answer. */
const STOP_WORDS = [
  "stop talking",
  "stop speaking",
  "stop it",
  "be quiet",
  "keep quiet",
  "shut up",
  "silence",
  "quiet please",
  "pause",
  "stop",
];
/** Silence (ms) after real user speech before the turn is sent automatically. */
const TURN_SILENCE_MS = 3000;
/** Mic energy that counts as real speech while the AI is quiet / speaking. */
const VAD_IDLE = 0.1;
const VAD_WHILE_SPEAKING = 0.24;
/** How long a detected user voice keeps the transcript trusted (ms). */
const USER_VOICE_TTL_MS = 900;
/** Echo tail after the AI stops speaking — transcripts here are ignored. */
const ECHO_TAIL_MS = 450;
/** How often the live frame is sampled to detect a new object (ms). */
const WATCH_INTERVAL_MS = 300;
/** Mean pixel change (0..1) that counts as "the camera moved to something new". */
const SCENE_CHANGE_DIFF = 0.1;
/** Frame must settle below this before the new object is analysed. */
const SCENE_SETTLE_DIFF = 0.045;
function matchesCommand(text: string, words: string[]) {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return words.some(
    (word) => clean === word || clean.startsWith(`${word} `) || clean.endsWith(` ${word}`),
  );
}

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

export function LiveAssistant({ withCamera = true }: { withCamera?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement>(null);
  // Real-time scene tracking: the last low-res frame signature, plus the state
  // machine that fires a fresh analysis as soon as the camera lands on a new
  // object and settles.
  const signatureRef = useRef<Float32Array | null>(null);
  const sceneMovingRef = useRef(false);
  const lastSceneTurnRef = useRef(0);
  // Bumped on every scene change so in-flight replies about the old object are
  // discarded instead of being spoken after the camera has moved on.
  const sceneSeqRef = useRef(0);
  // True while the AI is speaking about the scene (not answering a question).
  const sceneTurnRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<string | null>(null);
  const recognitionRef = useRef<ReturnType<typeof createRecognition>>(null);
  const meterStopRef = useRef<(() => void) | null>(null);
  const historyRef = useRef<Array<{ role: "user" | "assistant"; text: string }>>([]);
  const unbilledRef = useRef(0);
  const billingRef = useRef(false);
  const activeRef = useRef(false);
  const gateRef = useRef(false); // true while processing/speaking -> ignore mic input
  const busyRef = useRef(false);
  const speakingRef = useRef(false); // true only while the AI voice is talking
  const pendingRef = useRef<string | null>(null); // interruption captured mid-answer
  const memoryRef = useRef<string[]>([]); // session memory of observed objects/events
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const aiPausedRef = useRef(false);
  const qualityRef = useRef<QualityLevel>("standard");
  const failStreakRef = useRef(0);
  const backoffUntilRef = useRef(0);
  // Full-duplex voice isolation: mic energy decides whether a transcript came
  // from the user or from the assistant's own voice leaking through the speaker.
  const levelRef = useRef(0);
  const voiceHitsRef = useRef(0);
  const userVoiceAtRef = useRef(0);
  const speechEndedAtRef = useRef(0);
  // Speech is buffered so a full sentence is captured instead of the first fragment.
  const finalBufRef = useRef("");
  const submitTimerRef = useRef<number | null>(null);
  // Only a transcript backed by real detected user speech may be sent.
  const userSpokeRef = useRef(false);
  // TTS playback amplitude, used only to lip-sync the presenter avatar.
  const presenterLevelRef = useRef(0);

  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [micOn, setMicOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  // The AI voice used for spoken replies; changing it here saves the choice.
  const [voiceId, setVoiceId] = useState(DEFAULT_VOICE_ID);
  const [level, setLevel] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [heard, setHeard] = useState("");
  const [answer, setAnswer] = useState("");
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

  const {
    total: accountCredits,
    ensureCredits,
    openUpgrade,
    refresh: refreshCredits,
  } = useCredits();

  useEffect(() => setMicSupported(speechSupported()), []);

  /* ---------------- voice isolation + barge-in ---------------- */

  /** Cut the AI voice instantly so the user can talk over it (<200ms). */
  const bargeIn = useCallback(() => {
    if (!speakingRef.current) return;
    speakingRef.current = false;
    speechEndedAtRef.current = 0;
    cancelSpeech();
    setStatus("listening");
  }, []);

  const handleLevel = useCallback(
    (value: number) => {
      levelRef.current = value;
      setLevel(value);
      const threshold = speakingRef.current ? VAD_WHILE_SPEAKING : VAD_IDLE;
      if (value > threshold) {
        voiceHitsRef.current += 1;
        if (voiceHitsRef.current >= 2) {
          userVoiceAtRef.current = Date.now();
          userSpokeRef.current = true;
          if (speakingRef.current) bargeIn();
        }
      } else {
        voiceHitsRef.current = 0;
      }
    },
    [bargeIn],
  );

  /* ---------------- recognition control ---------------- */

  const stopRecognition = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (submitTimerRef.current) window.clearTimeout(submitTimerRef.current);
    submitTimerRef.current = null;
    finalBufRef.current = "";
    if (!recognition) return;
    recognition.onresult = null;
    recognition.onend = null;
    recognition.onerror = null;
    try {
      recognition.abort();
    } catch {
      /* ignore */
    }
  }, []);

  const stopEverything = useCallback(() => {
    activeRef.current = false;
    stopRecognition();
    cancelSpeech();
    meterStopRef.current?.();
    meterStopRef.current = null;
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
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
    setStatus("idle");
    setLevel(0);
    setTranscript("");
    setTorchOn(false);
    setTorchSupported(false);
    setZoomCaps(null);
    setAiPaused(false);
    aiPausedRef.current = false;
    presenterLevelRef.current = 0;
  }, [stopRecognition]);

  useEffect(() => () => stopEverything(), [stopEverything]);

  // Custom avatar images are held only as an in-memory object URL for this
  // session — never uploaded or persisted anywhere — and are released on unmount.
  useEffect(
    () => () => {
      if (customAvatarUrl) URL.revokeObjectURL(customAvatarUrl);
    },
    [customAvatarUrl],
  );

  /* ---------------- billing (camera sessions only) ---------------- */

  const flushBilling = useCallback(
    async (end = false) => {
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
          stopEverything();
        } else if (result.balance.total <= result.perSecond * 60) {
          toast.warning(
            `Low credits: ${result.balance.total} left (about ${Math.floor(result.balance.total / Math.max(1, result.perSecond))}s of camera time).`,
          );
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Billing failed — session stopped.");
        sessionRef.current = null;
        stopEverything();
      } finally {
        billingRef.current = false;
      }
    },
    [stopEverything],
  );

  // Load the saved voice (account preference falls back to this device).
  useEffect(() => {
    setVoiceId(applyVoicePreference());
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
          stopEverything();
        }
        return next;
      });
      if (unbilledRef.current >= TICK_SECONDS) void flushBilling(false);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [withCamera, active, maxMinutes, flushBilling, stopEverything]);

  /* ---------------- frame capture + AI turn ---------------- */

  const captureFrame = (): string | null => {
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
  };

  const startRecognition = useCallback(() => {
    if (!activeRef.current || !micOn || recognitionRef.current) return;
    const recognition = createRecognition();
    if (!recognition) return;
    recognitionRef.current = recognition;
    recognition.onstart = () => {
      if (!gateRef.current) setStatus("listening");
    };
    recognition.onresult = (event: any) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) final += result[0].transcript;
        else interim += result[0].transcript;
      }
      const spoken = final.trim();
      const candidate = (spoken || interim).trim();

      // Spoken commands are honoured at any time, even mid-answer.
      if (candidate && matchesCommand(candidate, STOP_WORDS)) {
        finalBufRef.current = "";
        if (submitTimerRef.current) window.clearTimeout(submitTimerRef.current);
        submitTimerRef.current = null;
        speakingRef.current = false;
        cancelSpeech();
        setTranscript("");
        setStatus("listening");
        return;
      }

      // Voice isolation: the assistant must never hear or transcribe itself.
      // While it speaks, a transcript is only trusted when the mic meter (with
      // AEC/NS/AGC applied) proves a real human voice is present — otherwise it
      // is speaker echo and is dropped. A trusted voice barges in immediately.
      const recentUserVoice = Date.now() - userVoiceAtRef.current < USER_VOICE_TTL_MS;
      if (speakingRef.current) {
        if (!recentUserVoice) {
          finalBufRef.current = "";
          return;
        }
        bargeIn();
      } else if (
        speechEndedAtRef.current &&
        Date.now() - speechEndedAtRef.current < ECHO_TAIL_MS &&
        !recentUserVoice
      ) {
        // Echo tail right after playback ended — not the user.
        finalBufRef.current = "";
        return;
      }

      if (interim.trim()) setTranscript((finalBufRef.current + " " + interim).trim());
      if (!spoken) return;

      // Buffer every final fragment, then submit once the user pauses, so
      // nothing spoken is skipped mid-sentence.
      finalBufRef.current = `${finalBufRef.current} ${spoken}`.trim();
      setTranscript(finalBufRef.current);
      if (submitTimerRef.current) window.clearTimeout(submitTimerRef.current);
      submitTimerRef.current = window.setTimeout(() => {
        submitTimerRef.current = null;
        const text = finalBufRef.current.trim();
        finalBufRef.current = "";
        // Never send anything the mic did not actually hear the user say.
        const spokeForReal = userSpokeRef.current;
        userSpokeRef.current = false;
        if (!text || text.length < 2 || !activeRef.current || !spokeForReal) return;
        setTranscript("");
        if (busyRef.current) {
          // Queue instead of dropping it while the AI is still answering.
          pendingRef.current = `${pendingRef.current ? `${pendingRef.current} ` : ""}${text}`;
          return;
        }
        void runTurnRef.current?.("ask", text);
      }, TURN_SILENCE_MS);
    };
    recognition.onerror = (event: any) => {
      if (event?.error === "not-allowed" || event?.error === "service-not-allowed") {
        toast.error("Microphone permission was blocked. Allow it to talk to your assistant.");
        setMicOn(false);
      }
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      // Auto-restart so the conversation keeps going until the user ends it.
      if (activeRef.current && micOn) {
        window.setTimeout(() => startRecognition(), 150);
      }
    };
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
    }
  }, [micOn, bargeIn]);

  const runTurn = useCallback(
    async (mode: Mode, spoken?: string) => {
      if (busyRef.current) return;
      if (aiPausedRef.current) return;
      if (Date.now() < backoffUntilRef.current) return;
      const text = (spoken ?? question).trim();
      if (mode === "ask" && !text) return;
      const current = getFirebaseAuth().currentUser;
      if (!current) {
        toast.error("You are signed out.");
        return;
      }
      busyRef.current = true;
      gateRef.current = true;
      const isScene = mode !== "ask";
      sceneTurnRef.current = isScene;
      const seqAtStart = sceneSeqRef.current;
      setStatus("processing");
      setHeard(mode === "ask" ? text : (MODES.find((m) => m.id === mode)?.label ?? ""));
      setAnswer("");
      try {
        const idToken = await current.getIdToken();
        let reply: string;
        if (withCamera) {
          const imageDataUrl = captureFrame();
          if (!imageDataUrl) throw new Error("Could not capture a frame — try again in a moment.");
          const result = await analyzeCameraFrame({
            data: {
              idToken,
              imageDataUrl,
              mode,
              question: text || undefined,
              memory: memoryRef.current.slice(-20),
            },
          });
          reply = result.text;
          if (result.memo) {
            memoryRef.current = [...memoryRef.current, result.memo].slice(-40);
          }
          setCredits(result.credits);
          // The camera moved while we were analysing: this answer is about an
          // object that is no longer visible, so never speak it.
          if (isScene && sceneSeqRef.current !== seqAtStart) {
            setStatus(micOn ? "listening" : "idle");
            return;
          }
        } else {
          const result = await askVoiceAssistant({
            data: { idToken, question: text, history: historyRef.current.slice(-8) },
          });
          reply = result.text;
        }
        failStreakRef.current = 0;
        setAnswer(reply);
        historyRef.current = [
          ...historyRef.current,
          {
            role: "user" as const,
            text: text || (MODES.find((m) => m.id === mode)?.label ?? "look"),
          },
          { role: "assistant" as const, text: reply },
        ].slice(-10);
        if (voiceOn) {
          setStatus("speaking");
          // Keep the mic open while speaking so the user can interrupt.
          speakingRef.current = true;
          gateRef.current = false;
          startRecognition();
          await speakText(reply, {
            voiceId: PRESENTER_VOICE[presenterMode] ?? voiceId,
            onLevel: (v) => {
              presenterLevelRef.current = v;
            },
          });
          speakingRef.current = false;
          speechEndedAtRef.current = Date.now();
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "The assistant failed. Try again.";
        failStreakRef.current += 1;
        if (failStreakRef.current >= 2) {
          const delay = BACKOFF_MS[Math.min(failStreakRef.current - 2, BACKOFF_MS.length - 1)]!;
          backoffUntilRef.current = Date.now() + delay;
          setNotice(
            `Connection is unstable — pausing camera analysis briefly (${Math.round(delay / 1000)}s).`,
          );
          window.setTimeout(() => setNotice((n) => (n === null ? n : null)), delay);
        }
        toast.error(message);
      } finally {
        busyRef.current = false;
        gateRef.current = false;
        if (speakingRef.current) {
          speakingRef.current = false;
          speechEndedAtRef.current = Date.now();
        }
        setQuestion("");
        const interrupted = pendingRef.current;
        pendingRef.current = null;
        if (activeRef.current) {
          setStatus(micOn ? "listening" : "idle");
          startRecognition();
          // One user turn = one AI reply. The only follow-up allowed is real
          // speech the user said while the assistant was answering.
          if (interrupted) void runTurnRef.current?.("ask", interrupted);
        } else {
          setStatus("idle");
        }
      }
    },
    [
      question,
      withCamera,
      voiceOn,
      voiceId,
      micOn,
      presenterMode,
      startRecognition,
      stopRecognition,
    ],
    // stopRecognition intentionally kept out of the flow: the mic stays live.
  );

  // Lets the finally block re-enter a fresh turn after an interruption.
  const runTurnRef = useRef<typeof runTurn | null>(null);
  useEffect(() => {
    runTurnRef.current = runTurn;
  }, [runTurn]);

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

      if (diff > SCENE_CHANGE_DIFF) {
        // A new object is coming into view: drop whatever is being said about
        // the old one right away and invalidate any in-flight analysis.
        if (!sceneMovingRef.current) {
          sceneSeqRef.current += 1;
          sceneMovingRef.current = true;
          if (speakingRef.current && sceneTurnRef.current) {
            speakingRef.current = false;
            cancelSpeech();
            setAnswer("");
            setStatus("listening");
          }
        }
        return;
      }

      // The camera settling on a new object never starts a turn on its own —
      // it only resets tracking so the next user question is about what is
      // currently in view.
      if (sceneMovingRef.current && diff < SCENE_SETTLE_DIFF) {
        sceneMovingRef.current = false;
        lastSceneTurnRef.current = Date.now();
      }
    }, WATCH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [withCamera, active, sampleSignature]);

  /* ---------------- session start ---------------- */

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
        qualityRef.current = quality;
        streamRef.current?.getTracks().forEach((track) => track.stop());
        const dims = QUALITY_VIDEO[quality];
        const stream = await navigator.mediaDevices.getUserMedia({
          video: withCamera
            ? { facingMode: mode, width: { ideal: dims.width }, height: { ideal: dims.height } }
            : false,
          audio: MIC_CONSTRAINTS,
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
        meterStopRef.current?.();
        meterStopRef.current = createVoiceMeter(stream, handleLevel);
        setFacing(mode);
        setActive(true);
        activeRef.current = true;
        setAiPaused(false);
        aiPausedRef.current = false;
        // Go flat: hide every overlay so only the credit counter stays visible.
        setShowChrome(false);
        setTranscript("");
        setHeard("");
        setAnswer("");
        setStatus(micOn ? "listening" : "idle");
        startRecognition();
        // The session starts silent: the assistant waits for real user speech
        // (or a tapped mode button) before it ever answers.
        userSpokeRef.current = false;
        lastSceneTurnRef.current = Date.now();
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
    [
      withCamera,
      micOn,
      quality,
      startRecognition,
      handleLevel,
      ensureCredits,
      openUpgrade,
      refreshCredits,
    ],
  );

  const end = useCallback(async () => {
    if (withCamera) await flushBilling(true);
    sessionRef.current = null;
    historyRef.current = [];
    setShowChrome(true);
    stopEverything();
  }, [withCamera, flushBilling, stopEverything]);

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    if (!next) {
      stopRecognition();
      setTranscript("");
      setStatus(active ? "idle" : "idle");
    } else if (activeRef.current) {
      setStatus("listening");
      window.setTimeout(() => startRecognition(), 100);
    }
  };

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
      cancelSpeech();
      speakingRef.current = false;
      setStatus("idle");
      toast.info("AI camera processing paused — billing paused too.");
    } else if (activeRef.current) {
      setStatus(micOn ? "listening" : "idle");
    }
  }, [micOn]);

  /* ---------------- UI ---------------- */

  // "Flat" mode: session live with every overlay hidden except the credit meter.
  const flat = active && !showChrome;

  return (
    <div className="relative flex h-[calc(100dvh-4rem)] w-full flex-col overflow-hidden bg-black">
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
        {!flat && (transcript || heard) && (
          <p className="mx-auto max-w-3xl rounded-2xl border border-border/50 bg-background/60 px-4 py-2 text-sm text-muted-foreground backdrop-blur-md">
            <span className="text-neon">You:</span> {transcript || heard}
          </p>
        )}
        {!flat && (answer || status === "processing") && (
          <div className="mx-auto max-w-3xl rounded-2xl border border-neon/30 bg-background/75 px-4 py-3 text-sm leading-relaxed shadow-[0_0_40px_hsl(var(--neon)/0.15)] backdrop-blur-xl">
            {status === "processing" && !answer ? (
              <span className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-neon" /> Thinking...
              </span>
            ) : (
              <p className="whitespace-pre-wrap">{answer}</p>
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
                Live voice recognition is not supported in this browser — you can still type your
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
              cancelSpeech();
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
                onChange={(event) => setQuality(event.target.value as QualityLevel)}
                disabled={active}
                className="rounded-md border border-border/60 bg-background/70 px-2 py-1 text-xs text-foreground backdrop-blur-md"
              >
                {QUALITY_LEVELS.map((q) => (
                  <option key={q} value={q}>
                    {QUALITY_LABEL[q]}
                  </option>
                ))}
              </select>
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
              value={voiceId}
              onChange={(next) => {
                setVoiceId(next);
                writeLocalVoice(next);
                cancelSpeech();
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
                onClick={() => void runTurn(id)}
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
            if (!question.trim()) return;
            void runTurn("ask");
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
  );
}
