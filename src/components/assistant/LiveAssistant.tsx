import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { trackEvent } from "@/lib/analytics";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Minimize2,
  RefreshCw,
  Settings2,
  X,
  User2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  startLiveCameraSession,
  tickLiveCameraSession,
} from "@/lib/credits.functions";
import { assessCameraQuality } from "@/lib/vision.functions";
import {
  DEFAULT_CAMERA_QUALITY_POLICY,
  QUALITY_CAPTURE,
  readConsent,
  type CameraQualityPolicy,
  type FrameMetrics,
} from "@/lib/camera-quality";
import { registerActiveTrack, onTorchChange, isTorchOn, executeIntent } from "@/lib/device/engine";


import { cancelSpeech } from "@/lib/speech";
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
  type QualityLevel,
} from "@/lib/quality-pricing";
import { useVoiceEngine, type VoiceEngineState } from "@/hooks/use-voice-engine";
import {
  DEFAULT_VOICE_SETTINGS,
  readLocalVoiceSettings,
  VOICE_LANGUAGES,
  type VoiceSettings,
  voiceById,
  writeLocalVoiceSettings,
} from "@/lib/voice-settings";
import { VOICE_OPTIONS } from "@/lib/voices";
import { LiveVoiceView } from "./LiveVoiceView";
import { LiveCameraView } from "./LiveCameraView";
import { cn } from "@/lib/utils";

type LiveMode = "voice" | "camera";
type Mode = "describe" | "watch" | "read" | "identify" | "navigate" | "ask";
type Status = "idle" | "listening" | "processing" | "speaking";

const TICK_SECONDS = 10;
const QUALITY_VIDEO = QUALITY_CAPTURE;
const WATCH_INTERVAL_MS = 300;
const SCENE_CHANGE_DIFF = 0.1;
const SCENE_SETTLE_DIFF = 0.045;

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

export function LiveAssistant({ withCamera = true, onExit }: { withCamera?: boolean; onExit?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const signatureRef = useRef<Float32Array | null>(null);
  const sceneMovingRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<string | null>(null);
  const unbilledRef = useRef(0);
  const billingRef = useRef(false);
  const activeRef = useRef(false);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const aiPausedRef = useRef(false);
  const voiceSettingsRef = useRef<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const qualityRef = useRef<QualityLevel>("standard");
  const motionRef = useRef(0);
  const pendingUpgradeRef = useRef<QualityLevel | null>(null);
  const lastAskedAtRef = useRef(0);
  const switchingRef = useRef(false);
  const presenterLevelRef = useRef(0);
  const internalVoiceSettingsRef = useRef<VoiceSettings>(DEFAULT_VOICE_SETTINGS);

  const [liveMode, setLiveMode] = useState<LiveMode>(withCamera ? "camera" : "voice");
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [voiceOn, setVoiceOn] = useState(true);
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  voiceSettingsRef.current = voiceSettings;
  const [level, setLevel] = useState(0);
  const [credits, setCredits] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [spent, setSpent] = useState(0);
  const [perSecond, setPerSecond] = useState(1);
  const [maxMinutes, setMaxMinutes] = useState(30);
  const [micSupported, setMicSupported] = useState(true);
  const [quality, setQuality] = useState<QualityLevel>("standard");
  const [aiPaused, setAiPaused] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [presenterMode, setPresenterMode] = useState<PresenterMode>("camera");
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [smartMode, setSmartMode] = useState(false);
  const [policy, setPolicy] = useState<CameraQualityPolicy>(DEFAULT_CAMERA_QUALITY_POLICY);
  const [minimized, setMinimized] = useState(false);
  const [askFloating, setAskFloating] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(isTorchOn());


  useEffect(() => {
    setIsLiveActive(active);
  }, [active]);

  // Keep the preview bound to the real camera stream after the video element
  // becomes visible. Some mobile browsers/WebViews can miss the first play()
  // while the session is still transitioning from "starting" to "active".
  useEffect(() => {
    if (liveMode !== "camera" || !active) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    const playPreview = () => {
      void video.play().catch((error) => {
        console.warn("Live Camera preview playback failed", error);
        setNotice("Camera is connected, but the preview could not start. Check camera permission and try again.");
      });
    };
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) playPreview();
    else video.addEventListener("loadedmetadata", playPreview, { once: true });
    return () => video.removeEventListener("loadedmetadata", playPreview);
  }, [active, liveMode]);

  // Sync settings when modified elsewhere (e.g. Settings page)
  useEffect(() => {
    const handleStorage = () => {
      const latest = readLocalVoiceSettings();
      setVoiceSettings(latest);
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    return onTorchChange((on: boolean) => setTorchOn(on));
  }, []);


  const { ensureCredits, openUpgrade, refresh: refreshCredits } = useCredits();


  useEffect(() => {
    setMicSupported(typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia));
    const initial = readLocalVoiceSettings();
    setVoiceSettings(initial);
  }, []);

  const captureFrame = useCallback((): string | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return null;
    const maxWidth = 1024;
    const width = Math.min(video.videoWidth, maxWidth);
    const scale = width / video.videoWidth;
    canvas.width = width;
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.7);
  }, []);

  const captureScreenFrame = useCallback((): string | null => {
    const video = screenVideoRef.current;
    const canvas = canvasRef.current;
    if (!screenStreamRef.current || !video || !canvas || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return null;
    const maxWidth = 1024;
    const width = Math.min(video.videoWidth, maxWidth);
    const scale = width / video.videoWidth;
    canvas.width = width;
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.7);
  }, []);

  const endSessionRef = useRef<() => void>(() => {});
  const voice = useVoiceEngine({
    settings: voiceSettings,
    onEndSessionCommand: () => endSessionRef.current(),
    onSmartModeCommand: (enabled) => { setSmartMode(enabled); setVoiceOn(!enabled); },
    voiceOut: smartMode ? false : voiceOn,
    responseMode: smartMode ? "smart" : "normal",
    getExternalStream: () => streamRef.current,
    getFrame: liveMode === "camera" ? captureFrame : undefined,
    getScreenFrame: screenActive ? captureScreenFrame : undefined,
    getIdToken: async () => {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("You are signed out.");
      return current.getIdToken();
    },
    onSpeechLevel: (value) => { presenterLevelRef.current = value; },
    onTurn: () => {},
    onError: (message) => toast.error(message),
  });

  const status = toStatus(voice.state, voice.muted);
  const micOn = !voice.muted;

  useEffect(() => {
    if (!active) {
      setLevel(0);
      return;
    }
    const interval = window.setInterval(() => setLevel(voice.level.current), 90);
    return () => window.clearInterval(interval);
  }, [active, voice.level]);

  const stopEverything = useCallback(() => {
    activeRef.current = false;
    voice.stop();
    cancelSpeech();
    videoTrackRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
    setScreenActive(false);
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
    setLevel(0);
    setAiPaused(false);
    aiPausedRef.current = false;
    presenterLevelRef.current = 0;
    registerActiveTrack(null);
    setTorchSupported(false);

  }, [voice]);

  const stopRef = useRef(stopEverything);
  stopRef.current = stopEverything;
  useEffect(() => () => stopRef.current(), []);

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
        toast.error("Credits exhausted — Session stopped.");
        sessionRef.current = null;
        stopRef.current();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Billing failed.");
      sessionRef.current = null;
      stopRef.current();
    } finally {
      billingRef.current = false;
    }
  }, []);

  const start = useCallback(
    async (mode: "user" | "environment") => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        toast.error("Not supported.");
        return;
      }
      if (liveMode === "camera" && !ensureCredits(0.1)) return;
      setStarting(true);
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) throw new Error("Signed out.");
        voice.stop();
        streamRef.current?.getTracks().forEach((track) => track.stop());
        const dims = QUALITY_VIDEO[qualityRef.current];
        // Open the camera/mic and the billing session at the same time so the
        // user never waits for one before the other starts.
        const mediaPromise = navigator.mediaDevices.getUserMedia({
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
        if (liveMode === "camera" && !sessionRef.current) {
          const idToken = await current.getIdToken();
          try {
            const session = await startLiveCameraSession({ data: { idToken, quality } });
            sessionRef.current = session.sessionId;
            setPerSecond(session.perSecond);
            setPolicy(session.policy);
            setQuality(session.quality);
            qualityRef.current = session.quality;
            setCredits(session.balance.total);
            setMaxMinutes(session.maxSessionMinutes);
            setElapsed(0);
            setSpent(0);
            unbilledRef.current = 0;
          } catch (error) {
            void mediaPromise.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
            openUpgrade(error instanceof Error ? error.message : "Credits needed.");
            setStarting(false);
            return;
          }
        }
        const stream = await mediaPromise;
        streamRef.current = stream;
        if (liveMode === "camera" && videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrackRef.current = videoTrack;
          registerActiveTrack(videoTrack);
          
          // Check capability
          const caps = videoTrack.getCapabilities?.() as any;
          setTorchSupported(!!caps?.torch);
        }

        setActive(true);

        activeRef.current = true;
        await voice.start();
        trackEvent(liveMode === "camera" ? "camera_started" : "voice_started");
        void refreshCredits();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to start.");
      } finally {
        setStarting(false);
      }
    },
    [liveMode, quality, ensureCredits, openUpgrade, refreshCredits, voice],
  );

  const startScreenShare = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      });
      screenStreamRef.current = stream;
      const video = screenVideoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setScreenActive(true);
      stream.getTracks().forEach((track) => {
        track.onended = () => {
          stream.getTracks().forEach((item) => item.stop());
          if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
          screenStreamRef.current = null;
          setScreenActive(false);
        };
      });
      toast.success("Screen sharing active. Choose the window or tab you want BQ Sqwad AI to analyze.");
    } catch (error) {
      toast.error("Could not start screen sharing.");
    }
  }, []);

  const end = useCallback(async () => {
    if (liveMode === "camera") await flushBilling(true);
    sessionRef.current = null;
    voice.clearConversation();
    if (onExit) onExit();
    stopEverything();
  }, [liveMode, flushBilling, voice, stopEverything, onExit]);
  endSessionRef.current = () => { void end(); };

  // If the assistant explicitly announces that it is ending the live session,
  // perform the teardown instead of leaving the microphone/camera running.
  const handledAssistantEndRef = useRef("");
  useEffect(() => {
    const answer = voice.answer.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\\s+/g, " ").trim();
    if (!active || !answer || answer === handledAssistantEndRef.current) return;
    const explicitEnd = [
      "i am ending this live session now",
      "i m ending this live session now",
      "i will end this live session now",
      "i ll end this live session now",
      "i am stopping the live camera now",
      "i m stopping the live camera now",
      "i am ending the live voice session now",
      "i m ending the live voice session now",
    ].some((phrase) => answer.includes(phrase));
    if (explicitEnd) {
      handledAssistantEndRef.current = answer;
      endSessionRef.current();
    }
  }, [active, voice.answer]);

  const orbState: OrbState = !active ? "idle" : voice.state === "error" ? "error" : status === "processing" ? "thinking" : status === "speaking" ? "speaking" : micOn ? "listening" : "idle";

  const activeVoice = voiceById(voiceSettings.voiceId);
  const avatarMode = presenterMode === "female" ? "female" : presenterMode === "male" ? "male" : presenterMode;

  const handleVoiceChange = (id: string) => {
    writeLocalVoiceSettings({ voiceId: id });
    setVoiceSettings(prev => ({ ...prev, voiceId: id }));
    // Ensure the voice engine and global speech module are updated immediately
    import("@/lib/speech").then(({ setPreferredVoice }) => {
      setPreferredVoice(id);
    });
  };

  const handlePresenterChange = (mode: PresenterMode) => {
    setPresenterMode(mode);
    // §7: Synchronize voice with avatar gender and LOCK it
    let targetVoiceId = voiceSettings.voiceId;
    
    if (mode === "female" || mode === "ella" || mode === "star" || mode === "goodshina") {
      const femaleVoice = VOICE_OPTIONS.find(v => v.gender === "female" && (mode === "female" || v.id.toLowerCase().includes(mode)));
      targetVoiceId = femaleVoice?.id || VOICE_OPTIONS.find(v => v.gender === "female")?.id || targetVoiceId;
    } else if (mode === "male" || mode === "ziking" || mode === "ep") {
      const maleVoice = VOICE_OPTIONS.find(v => v.gender === "male" && (mode === "male" || v.id.toLowerCase().includes(mode)));
      targetVoiceId = maleVoice?.id || VOICE_OPTIONS.find(v => v.gender === "male")?.id || targetVoiceId;
    }

    if (targetVoiceId !== voiceSettings.voiceId) {
      handleVoiceChange(targetVoiceId);
    }
  };

  return (
    <>
      <video ref={screenVideoRef} autoPlay playsInline muted className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px opacity-0" aria-hidden="true" />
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

      <div className={cn("relative flex h-full w-full flex-col overflow-hidden bg-black", minimized ? "pointer-events-none fixed inset-0 -z-10 opacity-0" : "")}>
        {liveMode !== "camera" && (
        <div className="relative z-10 flex items-center justify-between p-4">
           <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-white">BQ Sqwad AI Live</span>
              <div className={cn("size-2 rounded-full", active ? "bg-emerald-500 animate-pulse" : "bg-white/30")} />
           </div>
           <Button variant="ghost" size="icon" className="text-white/40 hover:text-white" onClick={() => setShowSettings(true)}>
             <Settings2 className="size-5" />
           </Button>
        </div>
        )}

        <div className="flex-1 relative flex flex-col items-center justify-center">
            {active && liveMode !== "camera" && (
              <div className="absolute top-0 left-0 right-0 p-4 z-20 pointer-events-none">
                 <div className="max-w-md mx-auto bg-black/40 backdrop-blur-md rounded-2xl border border-white/5 p-3 text-center">
                    <p className="text-white/60 text-xs uppercase tracking-widest font-bold">
                       {status === "listening" ? "Assistant is listening..." : 
                        status === "processing" ? "Assistant is thinking..." :
                        status === "speaking" ? "Assistant is speaking..." : "Live Session Active"}
                    </p>
                 </div>
              </div>
            )}

            {active && smartMode && (
              <div className="absolute inset-x-3 top-3 z-40 mx-auto max-w-2xl rounded-2xl border border-sky-300/40 bg-slate-950/95 p-4 text-left shadow-2xl backdrop-blur-xl">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-xs font-bold uppercase tracking-widest text-sky-300">Smart Practice · Silent answers</span>
                  <span className="rounded-full bg-sky-400/15 px-2 py-1 text-[10px] text-sky-200">AI voice off</span>
                </div>
                <p className="mb-1 text-xs uppercase tracking-wide text-white/50">Heard</p>
                <p className="mb-3 text-sm text-white/80">{voice.transcript || "Listening for the next question…"}</p>
                <p className="mb-1 text-xs uppercase tracking-wide text-white/50">Suggested answer</p>
                <div className="max-h-[28vh] overflow-y-auto whitespace-pre-wrap text-base font-medium leading-relaxed text-white">{voice.answer || "Your answer will appear here as text."}</div>
              </div>
            )}
            {liveMode === "voice" ? (
                <LiveVoiceView 
                   state={orbState === "thinking" ? "processing" : (orbState === "error" ? "idle" : orbState)} 
                   level={level} 
                   micOn={micOn}
                   voiceOn={voiceOn}
                   active={active}
                   onToggleMic={() => voice.toggleMute()}
                    onToggleVoice={() => { if (smartMode) { setSmartMode(false); setVoiceOn(true); } else { setVoiceOn(!voiceOn); } voice.interrupt(); }}
                    onEnd={end}
                    onStart={() => start(facing)}
                    onOpenSettings={() => setShowSettings(true)}
                    onToggleScreen={() => screenActive ? (screenStreamRef.current?.getTracks().forEach(t => t.stop()), setScreenActive(false)) : startScreenShare()}
                    screenActive={screenActive}
                    smartMode={smartMode}
                 />
            ) : (
                <LiveCameraView 
                   videoRef={videoRef}
                   active={active}
                   starting={starting}
                   facing={facing}
                   presenterMode={avatarMode}
                   customAvatarUrl={customAvatarUrl}
                   onStart={() => start(facing)}
                   onEnd={end}
                   onFlip={() => void start(facing === "user" ? "environment" : "user")}
                   onPresenterChange={handlePresenterChange}
                   getLevel={() => presenterLevelRef.current}
                   onOpenSettings={() => setShowSettings(true)}
                   onSendText={(text) => voice.sendText(text)}
                   micOn={micOn}
                   onToggleMic={() => voice.toggleMute()}
                   torchSupported={torchSupported}
                   torchOn={torchOn}
                   onToggleTorch={() => {
                     void executeIntent({ type: torchOn ? "FLASHLIGHT_OFF" : "FLASHLIGHT_ON" });
                   }}
                />

            )}
        </div>

        <div className={cn("flex flex-col items-center justify-center gap-3 bg-gradient-to-t from-black via-black/80 to-transparent", liveMode === "camera" ? "p-2" : "p-6")}>
              <Button
                variant={smartMode ? "hero" : "ghost"}
                className={cn("rounded-full border border-sky-300/30 px-5", smartMode ? "bg-sky-500 text-white hover:bg-sky-400" : "text-white/70")}
                onClick={() => setSmartMode((enabled) => {
                  const next = !enabled;
                  setVoiceOn(!next);
                  return next;
                })}
                aria-pressed={smartMode}
                title="Text-only Smart Practice for mock interviews, accessibility, and permitted open-resource tasks"
              >
                {smartMode ? "Smart Practice · ON (silent)" : "Enable Smart Practice"}
              </Button>
              <p className="max-w-xl text-center text-[11px] text-white/45">For practice, accessibility, and permitted open-resource use. Say “turn on smart mode” or “turn off smart mode” to switch by voice.</p>
              <div className="flex justify-center gap-4">
             <Button 
                variant={liveMode === "voice" ? "hero" : "ghost"}
                className="rounded-full w-24"
                onClick={() => setLiveMode("voice")}
             >
                Voice
             </Button>
             <Button
                variant={liveMode === "camera" ? "hero" : "ghost"}
                className="rounded-full w-24"
                onClick={() => setLiveMode("camera")}
             >
                Camera
             </Button>
              </div>
        </div>
      </div>

      <AnimatePresence>
        {showSettings && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <div className="w-full max-w-md max-h-[85vh] overflow-y-auto bg-zinc-900 rounded-3xl border border-white/10 p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-white">Live Settings</h3>
                <Button variant="ghost" size="icon" onClick={() => setShowSettings(false)} className="rounded-full text-white/70">
                  <X className="size-5" />
                </Button>
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-white/60">Voice Output</label>
                  <div className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                    <span className="text-white font-medium">Spoken Answers</span>
                    <Button 
                       variant={voiceOn ? "hero" : "ghost"} 
                       size="sm"
                       onClick={() => setVoiceOn(!voiceOn)}
                       className="rounded-full"
                    >
                      {voiceOn ? "Enabled" : "Disabled"}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-white/60">Voice Selection</label>
                  <div className="grid grid-cols-2 gap-2">
                    {VOICE_OPTIONS.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => {
                          handleVoiceChange(v.id);
                          // Sync to profile if authenticated
                          const auth = getFirebaseAuth();
                          if (auth.currentUser) {
                            auth.currentUser.getIdToken().then(token => {
                              import("@/lib/account.functions").then(({ updateMyProfile }) => {
                                void updateMyProfile({ data: { idToken: token, voiceId: v.id } });
                              });
                            });
                          }
                        }}
                        className={cn(
                          "flex items-center gap-2 p-2 rounded-xl border transition-all text-left",
                          voiceSettings.voiceId === v.id
                            ? "bg-white text-black border-white"
                            : "bg-white/5 text-white/60 border-white/5 hover:bg-white/10"
                        )}
                      >
                        <User2 className="size-4 shrink-0" />
                        <div className="overflow-hidden">
                          <p className="text-xs font-bold truncate">{v.name}</p>
                          <p className="text-[10px] opacity-60 truncate">{v.gender}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-white/60">Intelligence</label>
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                    <span className="text-white font-medium">Standard Reasoning</span>
                  </div>
                </div>
                
                {liveMode === "camera" && (
                   <>
                   <div className="space-y-2">
                     <label className="text-sm font-medium text-white/60">Camera</label>
                     <div className="grid grid-cols-2 gap-2">
                       {([
                         { id: "environment" as const, label: "Back camera" },
                         { id: "user" as const, label: "Front camera" },
                       ]).map((option) => (
                         <button
                           key={option.id}
                           onClick={() => {
                             setFacing(option.id);
                             if (active) void start(option.id);
                           }}
                           className={cn(
                             "rounded-xl border p-3 text-xs font-bold transition-all",
                             facing === option.id
                               ? "border-white bg-white text-black"
                               : "border-white/5 bg-white/5 text-white/60 hover:bg-white/10",
                           )}
                         >
                           {option.label}
                         </button>
                       ))}
                     </div>
                   </div>

                   <div className="space-y-2">
                     <label className="text-sm font-medium text-white/60">Microphone</label>
                     <div className="flex items-center justify-between rounded-xl border border-white/5 bg-white/5 p-3">
                       <span className="font-medium text-white">Listening</span>
                       <Button
                         variant={micOn ? "hero" : "ghost"}
                         size="sm"
                         className="rounded-full"
                         onClick={() => voice.toggleMute()}
                       >
                         {micOn ? "On" : "Muted"}
                       </Button>
                     </div>
                   </div>

                   <div className="space-y-2">
                     <label className="text-sm font-medium text-white/60" htmlFor="live-language">Language</label>
                     <select
                       id="live-language"
                       value={voiceSettings.language}
                       onChange={(event) => {
                         const language = event.target.value;
                         writeLocalVoiceSettings({ language });
                         setVoiceSettings((prev) => ({ ...prev, language }));
                       }}
                       className="w-full rounded-xl border border-white/5 bg-white/5 p-3 text-sm font-medium text-white focus:outline-none"
                     >
                       {VOICE_LANGUAGES.map((option) => (
                         <option key={option.id} value={option.id} className="bg-zinc-900">
                           {option.label}
                         </option>
                       ))}
                     </select>
                   </div>

                   <div className="space-y-2">
                     <label className="text-sm font-medium text-white/60">Resolution</label>
                     <div className="p-3 bg-white/5 rounded-xl border border-white/5 flex justify-between items-center">
                       <span className="text-white font-medium">Adaptive Quality</span>
                       <span className="text-neon text-xs font-bold uppercase">{quality.toUpperCase()}</span>
                     </div>
                   </div>
                   </>
                )}
              </div>

              <Button 
                className="w-full mt-8 rounded-full py-6 text-lg font-bold"
                onClick={() => setShowSettings(false)}
              >
                Close Settings
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
