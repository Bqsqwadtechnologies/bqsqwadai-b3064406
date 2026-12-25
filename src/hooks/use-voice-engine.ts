/**
 * BQ Sqwad Voice Engine — the single authoritative real-time voice engine.
 *
 * Live Voice and Live Camera both run on this hook: there is no second engine,
 * no browser SpeechRecognition (its Android start/stop chime was the repeated
 * microphone beep, and its auto-restart loop made it constant) and no
 * record → stop → upload → reset button behaviour.
 *
 * Pipeline:
 *   mic PCM (AEC/NS/AGC) → adaptive VAD → end-of-turn detection
 *   → /api/transcribe (one complete WAV) → /api/voice-turn (streamed text)
 *   → sentence-by-sentence speech in the user's saved voice
 *   → barge-in cancels playback AND the in-flight reply, then listens again.
 *
 * Everything is torn down on end/unmount: MediaStream tracks, AudioContext,
 * ScriptProcessor, rAF loop, fetches and speech playback.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { cancelSpeech, createSpeechStream, MIC_CONSTRAINTS } from "@/lib/speech";
import { downsampleBuffer, encodeWav, floatTo16BitPCM } from "@/hooks/use-dictation";
import { recognitionLanguage, speedRate, type VoiceSettings } from "@/lib/voice-settings";
import { startTurnTrace } from "@/lib/voice-latency";

export type VoiceEngineState =
  | "idle"
  | "requesting_permission"
  | "ready"
  | "listening"
  | "user_speaking"
  | "processing"
  | "ai_speaking"
  | "interrupted"
  | "paused"
  | "ending"
  | "error";

export type VoiceTurn = { role: "user" | "assistant"; text: string };

const TARGET_SAMPLE_RATE = 16000;
/** Silence after real speech before the turn is sent (long enough for a breath). */
const END_SILENCE_MS = 480; // Optimized for fast response

/** A very short utterance gets extra grace so "hello…" is not cut in half. */
const SHORT_UTTERANCE_MS = 600;
const SHORT_END_SILENCE_MS = 800;
/** Fast Response Mode: 480ms endpointing for near-instant replies. */
const FAST_END_SILENCE_MS = 480;
const FAST_SHORT_END_SILENCE_MS = 600;
const MAX_UTTERANCE_MS = 45_000;
/** Speech must clear the adaptive noise floor by this margin. */
/** Lowered thresholds for more sensitive/accurate speech detection in quiet environments. */
const SPEECH_MARGIN = 2.4;
const SPEECH_FLOOR = 0.01;
/** While the AI speaks, only clearly louder, sustained input counts (echo guard). */
const BARGE_FLOOR = 0.08;
const BARGE_FRAMES = 5;
/** Frames of level above the speech threshold before a turn is considered started. */
const SPEECH_FRAMES = 2;
/** Rolling pre-roll kept while not capturing, so an interruption keeps its first words. */
const PREROLL_CHUNKS = 12;
const MIN_WAV_BYTES = 3600;

/** Only one voice session may exist in the whole app at a time. */
let sessionOwner: symbol | null = null;

function permissionMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone access is blocked. Allow the microphone for this site in your browser settings, then start voice again.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No microphone was found on this device.";
    case "NotReadableError":
    case "TrackStartError":
      return "Your microphone is being used by another app or tab. Close it and try again.";
    case "AbortError":
      return "The microphone stopped unexpectedly. Please try again.";
    default:
      return error instanceof Error
        ? error.message
        : "Could not start the microphone. Please try again.";
  }
}

export type VoiceEngineOptions = {
  /** Authoritative voice/language/style/speed settings. Never overridden here. */
  settings: VoiceSettings;
  /** Provides the current camera frame as a JPEG data URL, when a camera is on. */
  getFrame?: () => string | null;
  /** Provides a screen capture frame for vision when requested. */
  getScreenFrame?: () => string | null;
  /** Returns an already-open MediaStream (camera page owns camera + mic). */
  getExternalStream?: () => MediaStream | null;
  /** Decides whether this turn needs the camera frame. */
  needsVision?: (text: string) => boolean;
  /** Fires after each completed exchange (for chat persistence / transcripts). */
  onTurn?: (user: string, assistant: string) => void;
  onError?: (message: string) => void;
  /** End the owning live voice/camera session when the user gives a clear end-session command. */
  onEndSessionCommand?: () => void;
  /** Switch Smart Practice on/off directly from a spoken command. */
  onSmartModeCommand?: (enabled: boolean) => void;
  /** Called when the engine wants an ID token for the server call. */
  getIdToken: () => Promise<string>;
  /** Speak replies aloud (the user can mute the AI voice separately). */
  voiceOut?: boolean;
  /** Smart Practice returns text-only answers for on-screen reading. */
  responseMode?: "normal" | "smart";
  /** Live playback amplitude while the AI speaks (used for avatar lip-sync). */
  onSpeechLevel?: (level: number) => void;
  /** Fast Response Mode — shorter endpointing and earlier speech. Default on. */
  fastMode?: boolean;
};

export function useVoiceEngine(options: VoiceEngineOptions) {
  const {
    settings,
    getFrame,
    getScreenFrame,
    getExternalStream,
    needsVision,
    onTurn,
    onError,
    getIdToken,
    voiceOut = true,
  } = options;

  const [state, setState] = useState<VoiceEngineState>("idle");
  const [muted, setMuted] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<VoiceTurn[]>([]);

  const idRef = useRef<symbol | null>(null);
  const stateRef = useRef<VoiceEngineState>("idle");
  const mutedRef = useRef(false);
  const levelRef = useRef(0);
  const historyRef = useRef<VoiceTurn[]>([]);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const streamRef = useRef<MediaStream | null>(null);
  const ownsStreamRef = useRef(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sinkRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const chunksRef = useRef<Float32Array[]>([]);
  const prerollRef = useRef<Float32Array[]>([]);
  const inRateRef = useRef(TARGET_SAMPLE_RATE);
  const spokeRef = useRef(false);
  const speechFramesRef = useRef(0);
  const bargeFramesRef = useRef(0);
  const silenceSinceRef = useRef<number | null>(null);
  const speechStartedAtRef = useRef(0);
  const utteranceStartRef = useRef(0);
  const noiseFloorRef = useRef(0.006);

  const turnSeqRef = useRef(0);
  const replyAbortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const fastModeRef = useRef(true);
  fastModeRef.current = true;

  const setEngineState = useCallback((next: VoiceEngineState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const resetUtterance = useCallback(() => {
    chunksRef.current = [];
    prerollRef.current = [];
    spokeRef.current = false;
    speechFramesRef.current = 0;
    bargeFramesRef.current = 0;
    silenceSinceRef.current = null;
    speechStartedAtRef.current = 0;
    utteranceStartRef.current = Date.now();
  }, []);

  const teardownAudio = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    sinkRef.current?.disconnect();
    sinkRef.current = null;
    analyserRef.current?.disconnect();
    analyserRef.current = null;
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    }
    if (ownsStreamRef.current) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    } else {
      streamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });
    }
    streamRef.current = null;
    ownsStreamRef.current = false;
    levelRef.current = 0;
  }, []);

  /** Cancel speech and the in-flight reply so the user can talk immediately. */
  const interrupt = useCallback(() => {
    const wasSpeaking = stateRef.current === "ai_speaking" || stateRef.current === "processing";
    turnSeqRef.current += 1;
    replyAbortRef.current?.abort();
    replyAbortRef.current = null;
    cancelSpeech();
    busyRef.current = false;
    
    // Clear level meter immediately
    if (optionsRef.current.onSpeechLevel) optionsRef.current.onSpeechLevel(0);
    
    if (!idRef.current) return;
    if (wasSpeaking) setEngineState("interrupted");
    // Keep whatever the mic already heard: the pre-roll seeds the new utterance.
    chunksRef.current = [...prerollRef.current];
    prerollRef.current = [];
    spokeRef.current = chunksRef.current.length > 0;
    speechFramesRef.current = 0;
    bargeFramesRef.current = 0;
    silenceSinceRef.current = null;
    speechStartedAtRef.current = Date.now();
    utteranceStartRef.current = Date.now();
    setEngineState(mutedRef.current ? "paused" : spokeRef.current ? "user_speaking" : "listening");
  }, [setEngineState]);

  const fail = useCallback((message: string) => {
    setError(message);
    optionsRef.current.onError?.(message);
  }, []);

  /** Transcribe the captured utterance, stream the reply, speak it. */
  const runTurn = useCallback(
    async (payload: { audio?: Blob; text?: string }) => {
      const owner = idRef.current;
      if (!owner || busyRef.current) return;
      const seq = (turnSeqRef.current += 1);
      busyRef.current = true;
      setError(null);
      setEngineState("processing");

      const alive = () => idRef.current === owner && turnSeqRef.current === seq;

      const trace = startTurnTrace({
        fastMode: fastModeRef.current,
        language: settingsRef.current.language,
      });

      try {
        let spoken = payload.text?.trim() ?? "";

        // The auth token, the camera frame and the transcription are all
        // independent — starting them together removes a full round trip of
        // dead time from every turn.
        const tokenPromise = optionsRef.current.getIdToken();
        const earlyFrame = optionsRef.current.getFrame?.() ?? null;

        if (!spoken && payload.audio) {
          const form = new FormData();
          form.append("file", payload.audio, "turn.wav");
          // Never force a language the provider may not support: forcing is
          // what silently translates Pidgin/Igbo/Yoruba speech into English.
          const lang = recognitionLanguage(settingsRef.current.language);
          if (lang) form.append("language", lang);
          const transcribeToken = await tokenPromise;
          const res = await fetch("/api/transcribe", {
            method: "POST",
            headers: transcribeToken ? { Authorization: `Bearer ${transcribeToken}` } : undefined,
            body: form,
          });
          const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
          if (!res.ok) throw new Error(data.error || "We could not hear that. Please try again.");
          spoken = (data.text ?? "").trim();
          trace.mark("transcript");
        }

        if (!alive()) return;
        if (!spoken) {
          busyRef.current = false;
          void tokenPromise.catch(() => undefined);
          if (idRef.current) setEngineState(mutedRef.current ? "paused" : "listening");
          return;
        }
        setTranscript(spoken);
        setAnswer("");
        trace.meta({ questionChars: spoken.length });

        // Treat live-session commands locally so the AI does not answer "stop talking"
        // by speaking again. Explicit end commands also tear down camera/mic tracks and billing.
        const normalizedCommand = spoken.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
        const endSessionCommand =
          /^(stop listening|end session|end the session|stop session|stop the session|disconnect|close live|close the live session)$/.test(normalizedCommand) ||
          ["end live voice", "stop live voice", "end live camera", "stop live camera", "end live session", "stop live session", "turn off live voice", "turn off live camera", "end this live session", "stop this live session", "stop the live session", "end the live session"].some((phrase) => normalizedCommand.includes(phrase));
        const stopSpeakingCommand =
          ["stop", "stop now", "stop now please", "please stop", "stop talking", "stop talking now", "stop speaking", "stop speaking now", "stop responding", "stop the voice", "be quiet", "quiet", "quiet please", "silence", "be quiet now"].includes(normalizedCommand);
        const enableSmartMode = [
          "turn on smart mode", "enable smart mode", "smart mode on",
          "turn on smart practice", "enable smart practice", "silent answers on",
        ].some((phrase) => normalizedCommand.includes(phrase));
        const disableSmartMode = [
          "turn off smart mode", "disable smart mode", "smart mode off",
          "turn off smart practice", "disable smart practice", "silent answers off",
        ].some((phrase) => normalizedCommand.includes(phrase));
        if (enableSmartMode || disableSmartMode) {
          turnSeqRef.current += 1;
          replyAbortRef.current?.abort();
          replyAbortRef.current = null;
          cancelSpeech();
          busyRef.current = false;
          const enabled = enableSmartMode;
          optionsRef.current.onSmartModeCommand?.(enabled);
          setAnswer(enabled
            ? "Smart Practice enabled. Answers will appear as text without speech."
            : "Smart Practice disabled. Normal voice responses restored.");
          if (idRef.current) setEngineState(mutedRef.current ? "paused" : "listening");
          return;
        }
        if (endSessionCommand || stopSpeakingCommand) {
          turnSeqRef.current += 1;
          replyAbortRef.current?.abort();
          replyAbortRef.current = null;
          cancelSpeech();
          busyRef.current = false;
          if (endSessionCommand) {
            optionsRef.current.onEndSessionCommand?.();
          } else if (idRef.current) {
            setEngineState(mutedRef.current ? "paused" : "listening");
          }
          return;
        }

        // Device commands are executed by the shared Device Action Engine before
        // any model call, and the spoken reply is the real device outcome.
        const { handleSpokenDeviceCommand } = await import("@/lib/device/spoken");
        const deviceOutcome = await handleSpokenDeviceCommand(spoken);
        if (deviceOutcome) {
          if (!alive()) return;
          setAnswer(deviceOutcome.spoken);
          if (optionsRef.current.voiceOut !== false) {
            setEngineState("ai_speaking");
            const stream = createSpeechStream({
              voiceId: settingsRef.current.voiceId,
              lang: settingsRef.current.language,
              rate: speedRate(settingsRef.current.speed),
              ...(optionsRef.current.onSpeechLevel
                ? { onLevel: optionsRef.current.onSpeechLevel }
                : {}),
            });
            stream.push(deviceOutcome.spoken);
            stream.end();
            await stream.finished;
          }
          if (!alive()) return;
          const deviceHistory: VoiceTurn[] = [
            ...historyRef.current,
            { role: "user", text: spoken },
            { role: "assistant", text: deviceOutcome.spoken },
          ];
          historyRef.current = deviceHistory.slice(-16);
          setHistory(historyRef.current);
          optionsRef.current.onTurn?.(spoken, deviceOutcome.spoken);
          return;
        }

        // Vision is attached only when this turn actually needs the camera or screen.
        let imageDataUrl: string | undefined;
        const wanted = optionsRef.current.needsVision
          ? optionsRef.current.needsVision(spoken)
          : true;
        
        if (wanted) {
          const cameraFrame = optionsRef.current.getFrame?.() ?? earlyFrame;
          const screenFrame = optionsRef.current.getScreenFrame?.();
          imageDataUrl = screenFrame ?? cameraFrame ?? undefined;
        }
        trace.meta({ vision: Boolean(imageDataUrl) });

        const idToken = await tokenPromise;
        if (!alive()) return;

        const controller = new AbortController();
        replyAbortRef.current = controller;
        const res = await fetch("/api/voice-turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idToken,
            question: spoken,
            history: historyRef.current.slice(-10),
            style: settingsRef.current.style,
            language: settingsRef.current.language,
            responseMode: optionsRef.current.responseMode === "smart" ? "smart" : "normal",
            ...(imageDataUrl ? { imageDataUrl } : {}),
          }),
          signal: controller.signal,
        });
        trace.mark("request_sent");

        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || "The assistant could not answer that. Please try again.");
        }
        if (!res.body) throw new Error("The assistant sent an empty response. Please try again.");

        // Stream the reply: text appears progressively and the shared speech
        // engine starts talking on the first safe chunk while the rest is still
        // being generated — the next clips are fetched during playback so the
        // voice never stutters between sentences.
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let full = "";
        const voiceOut = optionsRef.current.voiceOut !== false;
        const stream = voiceOut
          ? createSpeechStream({
              voiceId: settingsRef.current.voiceId,
              lang: settingsRef.current.language,
              rate: speedRate(settingsRef.current.speed),
              ...(optionsRef.current.onSpeechLevel
                ? { onLevel: optionsRef.current.onSpeechLevel }
                : {}),
            })
          : null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!alive()) {
            void reader.cancel().catch(() => undefined);
            stream?.end();
            return;
          }
          full += value;
          trace.mark("first_token");
          setAnswer(full);
          if (stream) {
            if (full.trim()) setEngineState("ai_speaking");
            stream.push(value);
            if (stream.firstAudioAt !== null) trace.mark("first_audio");
          }
        }

        if (!alive()) {
          stream?.end();
          return;
        }
        stream?.end();
        trace.mark("reply_complete");
        // Wait for the queue to finish speaking before listening again.
        if (stream) await stream.finished;
        if (!alive()) return;
        if (stream?.firstAudioAt !== null) trace.mark("first_audio");
        trace.mark("speech_complete");

        const reply = full.trim();
        trace.meta({ replyChars: reply.length });
        const nextHistory: VoiceTurn[] = [
          ...historyRef.current,
          { role: "user", text: spoken },
          { role: "assistant", text: reply },
        ];
        historyRef.current = nextHistory.slice(-16);
        setHistory(historyRef.current);
        optionsRef.current.onTurn?.(spoken, reply);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return; // interrupted
        if (!alive()) return;
        trace.meta({
          error: err instanceof Error ? err.message : "Voice turn failed.",
        });
        fail(
          err instanceof Error
            ? err.message
            : "Voice is having trouble connecting. Check your network and try again.",
        );
      } finally {
        trace.finish();
        replyAbortRef.current = null;
        if (turnSeqRef.current === seq) {
          busyRef.current = false;
          resetUtterance();
          if (idRef.current) setEngineState(mutedRef.current ? "paused" : "listening");
        }
      }
    },
    [fail, resetUtterance, setEngineState, settings],
  );

  const runTurnRef = useRef(runTurn);
  runTurnRef.current = runTurn;

  /** Build the WAV for the finished utterance and hand it to the AI turn. */
  const submitUtterance = useCallback(() => {
    const chunks = chunksRef.current;
    const spoke = spokeRef.current;
    const inRate = inRateRef.current;
    resetUtterance();
    if (!spoke || !chunks.length) {
      if (idRef.current) setEngineState(mutedRef.current ? "paused" : "listening");
      return;
    }
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    const merged = new Float32Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    const wav = encodeWav(
      floatTo16BitPCM(downsampleBuffer(merged, inRate, TARGET_SAMPLE_RATE)),
      TARGET_SAMPLE_RATE,
    );
    if (wav.size < MIN_WAV_BYTES) {
      if (idRef.current) setEngineState(mutedRef.current ? "paused" : "listening");
      return;
    }
    void runTurnRef.current({ audio: wav });
  }, [resetUtterance, setEngineState]);

  /** rAF VAD loop: adaptive noise floor, turn detection and barge-in. */
  const tick = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser || !idRef.current) return;
    const buffer = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      const n = (buffer[i]! - 128) / 128;
      sum += n * n;
    }
    const rms = Math.sqrt(sum / buffer.length);
    levelRef.current = Math.min(1, rms * 6);

    const current = stateRef.current;
    const speakingNow = current === "ai_speaking";
    // Track the quiet background level so noisy rooms don't trigger turns.
    if (!speakingNow && rms < noiseFloorRef.current * 1.5) {
      noiseFloorRef.current = noiseFloorRef.current * 0.95 + rms * 0.05;
    }
    const speechThreshold = Math.max(SPEECH_FLOOR, noiseFloorRef.current * SPEECH_MARGIN);

    if (!mutedRef.current) {
      if (speakingNow || current === "processing") {
        // Echo guard: the AI's own output arrives quiet (AEC/NS/AGC) and
        // unsustained. Only clearly louder, sustained input is a real barge-in.
        // "processing" counts too: talking over the thinking phase must cancel
        // the in-flight reply instead of being ignored.
        if (rms >= Math.max(BARGE_FLOOR, speechThreshold * 2.2)) {
          bargeFramesRef.current += 1;
          if (bargeFramesRef.current >= BARGE_FRAMES) interrupt();
        } else {
          bargeFramesRef.current = 0;
        }
      } else if (
        current === "listening" ||
        current === "user_speaking" ||
        current === "interrupted"
      ) {
        const now = Date.now();
        if (rms >= speechThreshold) {
          speechFramesRef.current += 1;
          if (speechFramesRef.current >= SPEECH_FRAMES) {
            if (!spokeRef.current) {
              spokeRef.current = true;
              speechStartedAtRef.current = now;
              setEngineState("user_speaking");
            }
            silenceSinceRef.current = null;
          }
        } else {
          speechFramesRef.current = 0;
          if (spokeRef.current) {
            if (silenceSinceRef.current === null) silenceSinceRef.current = now;
            else {
              const spokenMs = now - speechStartedAtRef.current;
              const fast = fastModeRef.current;
              const needed =
                spokenMs < SHORT_UTTERANCE_MS
                  ? fast
                    ? FAST_SHORT_END_SILENCE_MS
                    : SHORT_END_SILENCE_MS
                  : fast
                    ? FAST_END_SILENCE_MS
                    : END_SILENCE_MS;
              if (now - silenceSinceRef.current >= needed) submitUtterance();
            }
          }
        }
        if (spokeRef.current && now - utteranceStartRef.current >= MAX_UTTERANCE_MS) {
          submitUtterance();
        }
      }
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [interrupt, setEngineState, submitUtterance]);

  const stop = useCallback(() => {
    if (!idRef.current) return;
    setEngineState("ending");
    turnSeqRef.current += 1;
    replyAbortRef.current?.abort();
    replyAbortRef.current = null;
    cancelSpeech();
    busyRef.current = false;
    teardownAudio();
    resetUtterance();
    if (sessionOwner === idRef.current) sessionOwner = null;
    idRef.current = null;
    setTranscript("");
    setMuted(false);
    mutedRef.current = false;
    setEngineState("idle");
  }, [resetUtterance, setEngineState, teardownAudio]);

  const start = useCallback(async () => {
    if (idRef.current) return true; // exactly one session
    if (sessionOwner) {
      fail("A voice session is already running in this app. End it before starting another.");
      return false;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      fail("This browser cannot access the microphone. Try Chrome, Edge or Safari.");
      setEngineState("error");
      return false;
    }
    const AudioCtx =
      typeof window !== "undefined"
        ? (window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (!AudioCtx) {
      fail("This browser does not support live audio processing.");
      setEngineState("error");
      return false;
    }

    const owner = Symbol("voice-session");
    sessionOwner = owner;
    idRef.current = owner;
    setError(null);
    setEngineState("requesting_permission");

    try {
      const external = optionsRef.current.getExternalStream?.() ?? null;
      let stream = external;
      if (stream && stream.getAudioTracks().length === 0) stream = null;
      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS });
        ownsStreamRef.current = true;
      } else {
        ownsStreamRef.current = false;
      }
      if (idRef.current !== owner) {
        if (ownsStreamRef.current) stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      streamRef.current = stream;

      const ctx: AudioContext = new AudioCtx();
      ctxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
      inRateRef.current = ctx.sampleRate;

      const source = ctx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyserRef.current = analyser;
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (!idRef.current || mutedRef.current) return;
        const frame = new Float32Array(event.inputBuffer.getChannelData(0));
        const s = stateRef.current;
        if (s === "listening" || s === "user_speaking" || s === "interrupted") {
          chunksRef.current.push(frame);
        } else {
          // Rolling pre-roll so an interruption never loses its first words.
          prerollRef.current.push(frame);
          if (prerollRef.current.length > PREROLL_CHUNKS) prerollRef.current.shift();
        }
      };

      source.connect(analyser);
      analyser.connect(processor);
      // A ScriptProcessorNode only runs while connected to a destination; a
      // silent gain keeps it alive without ever playing the mic back (no beep,
      // no feedback loop).
      const sink = ctx.createGain();
      sink.gain.value = 0;
      sinkRef.current = sink;
      processor.connect(sink);
      sink.connect(ctx.destination);

      noiseFloorRef.current = 0.006;
      resetUtterance();
      setTranscript("");
      setAnswer("");
      setEngineState("listening");
      rafRef.current = requestAnimationFrame(tick);
      return true;
    } catch (err) {
      teardownAudio();
      if (sessionOwner === owner) sessionOwner = null;
      idRef.current = null;
      fail(permissionMessage(err));
      setEngineState("error");
      return false;
    }
  }, [fail, resetUtterance, setEngineState, teardownAudio, tick]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    // A muted mic is really muted at the track level — never a fake UI state.
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    if (next) {
      chunksRef.current = [];
      prerollRef.current = [];
      spokeRef.current = false;
      if (idRef.current) setEngineState("paused");
    } else if (idRef.current) {
      resetUtterance();
      setEngineState(busyRef.current ? "processing" : "listening");
    }
  }, [resetUtterance, setEngineState]);

  /** Typed message in the same conversation (text + voice share one context). */
  const sendText = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    turnSeqRef.current += 1;
    cancelSpeech();
    busyRef.current = false;
    void runTurnRef.current({ text: trimmed });
  }, []);

  const clearConversation = useCallback(() => {
    historyRef.current = [];
    setHistory([]);
    setTranscript("");
    setAnswer("");
  }, []);

  useEffect(() => () => stop(), [stop]);

  // Changing the voice mid-answer must not leave the old voice talking.
  useEffect(() => {
    if (stateRef.current === "ai_speaking") interrupt();
  }, [settings.voiceId, settings.speed, interrupt]);

  const active = state !== "idle" && state !== "error";

  return {
    state,
    active,
    muted,
    transcript,
    answer,
    error,
    history,
    level: levelRef,
    start,
    stop,
    interrupt,
    toggleMute,
    sendText,
    clearConversation,
    isSpeaking: state === "ai_speaking",
  };
}

export const VOICE_STATE_LABEL: Record<VoiceEngineState, string> = {
  idle: "Not started",
  requesting_permission: "Asking for microphone…",
  ready: "Ready",
  listening: "Listening…",
  user_speaking: "Listening — you're speaking",
  processing: "Thinking…",
  ai_speaking: "Speaking…",
  interrupted: "Go ahead…",
  paused: "Microphone muted",
  ending: "Ending…",
  error: "Voice error",
};
