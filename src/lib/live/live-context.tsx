import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { AuthContext } from "@/lib/auth-context";
import { CreditsContext } from "@/lib/credits-context";
import { toast } from "sonner";
import { 
  createRecognition, 
  createSpeechStream, 
  cancelSpeech, 
  createVoiceMeter,
  MIC_CONSTRAINTS,
  DEFAULT_TTS_RATE
} from "@/lib/speech";
import { streamLiveResponse } from "@/lib/live/live.functions";
import { orchestrate } from "@/lib/orchestrator";

export type LiveStatus = "idle" | "connecting" | "connected" | "listening" | "thinking" | "speaking" | "reconnecting" | "error";

export type LiveSettings = {
  voiceId: string;
  speed: number;
  style: "concise" | "balanced" | "detailed";
  language: string;
  captions: boolean;
  autoListen: boolean;
  interrupt: boolean;
};

export type LiveSession = {
  id: string;
  userId: string;
  startedAt: string;
  status: LiveStatus;
};

type LiveContextState = {
  status: LiveStatus;
  session: LiveSession | null;
  settings: LiveSettings;
  isMuted: boolean;
  isCameraOn: boolean;
  isScreenSharing: boolean;
  transcript: Array<{ role: "user" | "assistant"; text: string }>;
  startLive: () => Promise<void>;
  endLive: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  toggleScreenShare: () => void;
  updateSettings: (settings: Partial<LiveSettings>) => void;
  level: number; // 0..1 audio level
};

const LiveContext = createContext<LiveContextState | null>(null);

const DEFAULT_SETTINGS: LiveSettings = {
  voiceId: "default",
  speed: 1.25,
  style: "balanced",
  language: "auto",
  captions: true,
  autoListen: true,
  interrupt: true,
};

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const auth = useContext(AuthContext) || { user: null, profile: null, loading: false };
  const credits = useContext(CreditsContext) || { ensureFreeChat: () => true };
  
  const profile = auth?.profile;
  const user = auth?.user;
  const ensureFreeChat = credits?.ensureFreeChat;
  
  const [status, setStatus] = useState<LiveStatus>("idle");
  const [session, setSession] = useState<LiveSession | null>(null);
  const [settings, setSettings] = useState<LiveSettings>(DEFAULT_SETTINGS);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [transcript, setTranscript] = useState<Array<{ role: "user" | "assistant"; text: string }>>([]);
  const [level, setLevel] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<any>(null);
  const speechStreamRef = useRef<ReturnType<typeof createSpeechStream> | null>(null);
  const meterCleanupRef = useRef<(() => void) | null>(null);
  // Invalidates older model replies whenever the user interrupts or ends Live mode.
  const liveTurnSeqRef = useRef(0);
  const liveActiveRef = useRef(false);

  const endLive = useCallback(() => {
    liveActiveRef.current = false;
    liveTurnSeqRef.current += 1;
    setStatus("idle");
    setSession(null);
    setIsCameraOn(false);
    setIsScreenSharing(false);
    
    cancelSpeech();
    speechStreamRef.current = null;
    
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    
    if (meterCleanupRef.current) {
      meterCleanupRef.current();
      meterCleanupRef.current = null;
    }
    
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    setLevel(0);
  }, []);

  const startLive = useCallback(async () => {
    if (!user) {
      toast.error("Please sign in to use Live mode.");
      return;
    }
    
    if (ensureFreeChat && !ensureFreeChat()) return;

    try {
      liveActiveRef.current = true;
      setStatus("connecting");
      
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: MIC_CONSTRAINTS
      });
      streamRef.current = stream;
      
      meterCleanupRef.current = createVoiceMeter(stream, (l: number) => setLevel(l));
      
      const recognition = createRecognition(settings.language === "auto" ? "en-US" : settings.language);
      if (!recognition) {
        throw new Error("Speech recognition not supported in this browser.");
      }
      
      recognition.onstart = () => setStatus("listening");
      recognition.onresult = (event: any) => {
        const result = event.results[event.results.length - 1];
        const heardText = String(result?.[0]?.transcript ?? "").trim();
        if (!result?.isFinal) {
          // SpeechRecognition emits interim hypotheses while the user is still
          // talking. Stop playback here, not after the final transcript arrives.
          if (settings.interrupt && heardText) {
            liveTurnSeqRef.current += 1;
            cancelSpeech();
            speechStreamRef.current = null;
            setStatus("listening");
          }
          return;
        }
        if (heardText) handleUserSpeech(heardText);
      };
      
      recognition.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        if (event.error !== "no-speech") {
          toast.error(`Microphone error: ${event.error}`);
        }
      };

      recognition.onend = () => {
        if (liveActiveRef.current && recognitionRef.current === recognition) {
          try { recognition.start(); } catch { /* already restarting or browser is shutting down */ }
        }
      };

      recognitionRef.current = recognition;
      recognition.start();

      const newSession: LiveSession = {
        id: `live_${Date.now()}`,
        userId: user.uid,
        startedAt: new Date().toISOString(),
        status: "connected"
      };
      
      setSession(newSession);
      setStatus("connected");
      setTranscript([]);
      
      toast.success("BQ Sqwad AI Live connected.");
    } catch (err) {
      console.error("Failed to start Live mode", err);
      setStatus("error");
      toast.error(err instanceof Error ? err.message : "Could not connect to Live mode.");
      endLive();
    }
  }, [user, settings.language, ensureFreeChat, endLive, status]);

  const handleUserSpeech = useCallback(
    async (text: string) => {
      if (!text.trim()) return;

      const normalizedCommand = text
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[.!?,]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const endSessionCommands = new Set([
        "stop live", "stop live voice", "end live", "end live voice",
        "stop live session", "end live session", "stop the live session",
        "end the live session", "stop listening", "disconnect",
      ]);
      if (endSessionCommands.has(normalizedCommand)) {
        endLive();
        return;
      }
      if (["stop camera", "stop the camera", "turn off camera", "turn off the camera"].includes(normalizedCommand)) {
        streamRef.current?.getVideoTracks().forEach((track) => track.stop());
        setIsCameraOn(false);
        liveTurnSeqRef.current += 1;
        cancelSpeech();
        speechStreamRef.current = null;
        setStatus("listening");
        return;
      }
      if (["stop", "stop now", "please stop", "stop talking", "stop speaking", "be quiet", "quiet", "quiet please", "silence"].includes(normalizedCommand)) {
        liveTurnSeqRef.current += 1;
        cancelSpeech();
        speechStreamRef.current = null;
        setStatus("listening");
        return;
      }

      // Barge-in: stop current audio immediately and make any older response stale.
      const turnSeq = ++liveTurnSeqRef.current;
      if (settings.interrupt) {
        cancelSpeech();
        speechStreamRef.current = null;
      }

      const orch = orchestrate(text, "companion");
      setTranscript((prev) => [...prev, { role: "user", text }]);
      setStatus("thinking");

      try {
        if (!user) throw new Error("Please sign in to use Live AI.");
        const response = await streamLiveResponse({
          data: {
            idToken: await user.getIdToken(),
            text,
            requestId: orch.id,
            history: transcript.map((t) => ({ role: t.role as any, content: t.text })),
            settings: {
              style: settings.style,
              language: settings.language,
            },
          },
        });

        if (turnSeq !== liveTurnSeqRef.current) return;
        const responseText = response.text;
        setTranscript((prev) => [...prev, { role: "assistant", text: responseText }]);

        const stream = createSpeechStream({
          voiceId: settings.voiceId,
          rate: settings.speed,
        });
        speechStreamRef.current = stream;

        setStatus("speaking");
        stream.push(responseText);
        stream.end();

        await stream.finished;
        if (turnSeq === liveTurnSeqRef.current) setStatus("listening");
      } catch (err) {
        if (turnSeq !== liveTurnSeqRef.current) return;
        console.error("Live AI response error", err);
        setStatus("connected");
        toast.error("Failed to get AI response.");
      }
    },
    [settings, transcript, endLive],
  );

  const toggleMute = () => {
    if (streamRef.current) {
      const audioTrack = streamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleCamera = async () => {
    if (isCameraOn) {
      const videoTrack = streamRef.current?.getVideoTracks()[0];
      videoTrack?.stop();
      setIsCameraOn(false);
    } else {
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
        if (streamRef.current) {
          streamRef.current.addTrack(videoStream.getVideoTracks()[0]);
        } else {
          streamRef.current = videoStream;
        }
        setIsCameraOn(true);
      } catch (err) {
        toast.error("Could not access camera.");
      }
    }
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      setIsScreenSharing(false);
      // Logic to stop screen share
    } else {
      try {
        // @ts-ignore
        await navigator.mediaDevices.getDisplayMedia({ video: true });
        setIsScreenSharing(true);
      } catch (err) {
        toast.error("Screen sharing not supported or denied.");
      }
    }
  };

  const updateSettings = (newSettings: Partial<LiveSettings>) => {
    setSettings(prev => ({ ...prev, ...newSettings }));
  };

  const value = useMemo(() => ({
    status,
    session,
    settings,
    isMuted,
    isCameraOn,
    isScreenSharing,
    transcript,
    startLive,
    endLive,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    updateSettings,
    level
  }), [status, session, settings, isMuted, isCameraOn, isScreenSharing, transcript, level]);

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  const ctx = useContext(LiveContext);
  if (!ctx) throw new Error("useLive must be used inside <LiveProvider>");
  return ctx;
}
