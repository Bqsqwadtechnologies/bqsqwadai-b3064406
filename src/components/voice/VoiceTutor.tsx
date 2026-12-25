import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, Square, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import { askVoiceAssistant } from "@/lib/vision.functions";
import { cancelSpeech, speakText, speechSupported, MIC_CONSTRAINTS } from "@/lib/speech";
import { VoiceSelect } from "@/components/voice/VoicePicker";
import { applyVoicePreference, writeLocalVoice } from "@/lib/voice-preference";
import { DEFAULT_VOICE_ID } from "@/lib/voices";
import { LiveWaveform } from "@/components/voice/LiveWaveform";
import { floatTo16BitPCM, downsampleBuffer, encodeWav } from "@/hooks/use-dictation";

type TutorStatus = "idle" | "listening" | "thinking" | "speaking" | "error";

const TARGET_SAMPLE_RATE = 16000;
const SILENCE_MS = 1200; // pause after speech before the turn is sent
const MAX_UTTERANCE_MS = 45_000;
const SPEECH_RMS = 0.02;
const BARGE_RMS = 0.09; // higher bar while the AI is talking (avoids speaker echo)
const MIN_WAV_BYTES = 3200;

const STATUS_LABEL: Record<TutorStatus, string> = {
  idle: "Tap start to talk",
  listening: "Listening…",
  thinking: "Thinking…",
  speaking: "Speaking…",
  error: "Something went wrong",
};

/** Advanced, full-duplex voice tutor: waits for silence, transcribes a
 * complete WAV via /api/transcribe, replies with AI speech, and lets the
 * learner interrupt (barge-in) by speaking or tapping. */
export function VoiceTutor() {
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<TutorStatus>("idle");
  const [micOn, setMicOn] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [voiceId, setVoiceId] = useState(DEFAULT_VOICE_ID);
  const [heard, setHeard] = useState("");
  const [answer, setAnswer] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micSupported, setMicSupported] = useState(true);

  const statusRef = useRef<TutorStatus>("idle");
  const activeRef = useRef(false);
  const micOnRef = useRef(true);
  const speakingRef = useRef(false);
  const busyRef = useRef(false);
  const levelRef = useRef(0);
  const historyRef = useRef<Array<{ role: "user" | "assistant"; text: string }>>([]);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const inputSampleRateRef = useRef(TARGET_SAMPLE_RATE);
  const spokeRef = useRef(false);
  const silenceStartRef = useRef<number | null>(null);
  const utteranceStartRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(
    () =>
      setMicSupported(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia),
    [],
  );
  useEffect(() => setVoiceId(applyVoicePreference()), []);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    micOnRef.current = micOn;
  }, [micOn]);

  const setStatusBoth = (s: TutorStatus) => {
    statusRef.current = s;
    setStatus(s);
  };

  const resetUtterance = () => {
    chunksRef.current = [];
    spokeRef.current = false;
    silenceStartRef.current = null;
    utteranceStartRef.current = Date.now();
  };

  const cleanupAudio = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    processorRef.current?.disconnect();
    processorRef.current = null;
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    analyserRef.current?.disconnect();
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const bargeIn = useCallback(() => {
    if (!speakingRef.current) return;
    speakingRef.current = false;
    cancelSpeech();
    setAnswer("");
    resetUtterance();
    setStatusBoth("listening");
  }, []);

  const runTurnRef = useRef<(() => Promise<void>) | null>(null);

  const submitUtterance = useCallback(async () => {
    const chunks = chunksRef.current;
    const spoke = spokeRef.current;
    const inRate = inputSampleRateRef.current;
    resetUtterance();
    if (!activeRef.current) return;

    if (!spoke || chunks.length === 0) {
      setStatusBoth("listening");
      return;
    }

    const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
    const merged = new Float32Array(totalLength);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    const wav = encodeWav(
      floatTo16BitPCM(downsampleBuffer(merged, inRate, TARGET_SAMPLE_RATE)),
      TARGET_SAMPLE_RATE,
    );
    if (wav.size < MIN_WAV_BYTES) {
      setStatusBoth("listening");
      return;
    }

    busyRef.current = true;
    setStatusBoth("thinking");
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", wav, "turn.wav");
      const signedIn = getFirebaseAuth().currentUser;
      if (!signedIn) throw new Error("Please sign in again.");
      const transcribeToken = await signedIn.getIdToken();
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { Authorization: `Bearer ${transcribeToken}` },
        body: formData,
      });
      const data = await res.json().catch(() => ({ error: "Transcription failed." }));
      if (!res.ok) throw new Error(data?.error || "Transcription failed. Please try again.");
      const text = typeof data?.text === "string" ? data.text.trim() : "";
      if (!text) {
        setStatusBoth(activeRef.current ? "listening" : "idle");
        busyRef.current = false;
        return;
      }
      setHeard(text);

      // Same Device Action Engine as chat, live voice and the companion.
      const { handleSpokenDeviceCommand } = await import("@/lib/device/spoken");
      const deviceOutcome = await handleSpokenDeviceCommand(text);
      if (deviceOutcome) {
        setAnswer(deviceOutcome.spoken);
        if (voiceOn && activeRef.current) {
          speakingRef.current = true;
          setStatusBoth("speaking");
          await speakText(deviceOutcome.spoken, {
            voiceId,
            onLevel: (v) => {
              levelRef.current = v;
            },
          });
          speakingRef.current = false;
          levelRef.current = 0;
        }
        return;
      }

      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("You are signed out.");
      const idToken = await current.getIdToken();
      const result = await askVoiceAssistant({
        data: { idToken, question: text, history: historyRef.current.slice(-8) },
      });
      const reply = result.text;
      setAnswer(reply);
      historyRef.current = [
        ...historyRef.current,
        { role: "user" as const, text },
        { role: "assistant" as const, text: reply },
      ].slice(-10);

      if (voiceOn && activeRef.current) {
        speakingRef.current = true;
        setStatusBoth("speaking");
        await speakText(reply, {
          voiceId,
          onLevel: (v) => {
            levelRef.current = v;
          },
        });
        speakingRef.current = false;
        levelRef.current = 0;
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The tutor could not respond. Try again.";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      busyRef.current = false;
      if (activeRef.current) setStatusBoth(micOnRef.current ? "listening" : "idle");
      else setStatusBoth("idle");
    }
  }, [voiceOn, voiceId]);

  useEffect(() => {
    runTurnRef.current = submitUtterance;
  }, [submitUtterance]);

  const tick = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser || !activeRef.current) return;
    const buffer = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(buffer);
    let sumSquares = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      const n = (buffer[i]! - 128) / 128;
      sumSquares += n * n;
    }
    const rms = Math.sqrt(sumSquares / buffer.length);

    const s = statusRef.current;
    if (s === "listening" && micOnRef.current) {
      levelRef.current = Math.min(1, rms * 6);
      const now = Date.now();
      if (rms >= SPEECH_RMS) {
        spokeRef.current = true;
        silenceStartRef.current = null;
      } else if (spokeRef.current) {
        if (silenceStartRef.current === null) silenceStartRef.current = now;
        else if (now - silenceStartRef.current >= SILENCE_MS) {
          void runTurnRef.current?.();
        }
      }
      if (now - utteranceStartRef.current >= MAX_UTTERANCE_MS) void runTurnRef.current?.();
    } else if (s === "speaking") {
      // Barge-in: real mic energy while the AI talks stops it immediately.
      if (rms >= BARGE_RMS) bargeIn();
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [bargeIn]);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("This browser does not support microphone access.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx: AudioContext = new AudioCtx();
      audioCtxRef.current = audioCtx;
      inputSampleRateRef.current = audioCtx.sampleRate;

      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyserRef.current = analyser;
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (statusRef.current === "listening" && micOnRef.current) {
          chunksRef.current.push(new Float32Array(event.inputBuffer.getChannelData(0)));
        }
      };
      source.connect(analyser);
      analyser.connect(processor);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      resetUtterance();
      activeRef.current = true;
      setActive(true);
      setErrorMsg(null);
      setHeard("");
      setAnswer("");
      setStatusBoth("listening");
      rafRef.current = requestAnimationFrame(tick);
    } catch (error) {
      cleanupAudio();
      const name = error instanceof DOMException ? error.name : "";
      toast.error(
        name === "NotAllowedError"
          ? "Microphone permission was blocked. Allow it in your browser settings."
          : "Could not start the microphone. Please try again.",
      );
    }
  }, [cleanupAudio, tick]);

  const end = useCallback(() => {
    activeRef.current = false;
    cancelSpeech();
    cleanupAudio();
    setActive(false);
    setStatusBoth("idle");
    levelRef.current = 0;
  }, [cleanupAudio]);

  useEffect(() => () => end(), [end]);

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    if (!next) {
      chunksRef.current = [];
      spokeRef.current = false;
      if (activeRef.current) setStatusBoth("idle");
    } else if (activeRef.current) {
      resetUtterance();
      setStatusBoth("listening");
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] w-full max-w-lg flex-col items-center justify-center gap-6 p-4">
      <div className="flex items-center gap-2 rounded-full border border-border/60 bg-background/70 px-4 py-1.5 text-xs backdrop-blur-md">
        <span
          className={`size-2 rounded-full ${
            !active
              ? "bg-muted-foreground"
              : status === "speaking"
                ? "bg-neon"
                : status === "thinking"
                  ? "bg-amber-400"
                  : "bg-emerald-400"
          } ${active && status !== "idle" ? "animate-pulse" : ""}`}
        />
        {active ? STATUS_LABEL[status] : "Not started"}
      </div>

      <div className="relative flex w-full flex-col items-center gap-3 rounded-3xl border border-border/50 bg-background/60 p-6 backdrop-blur-xl">
        <LiveWaveform
          getLevel={() => levelRef.current}
          active={active && status !== "idle"}
          className="h-20 w-full"
        />
        {heard && (
          <p className="w-full rounded-xl border border-border/40 bg-background/60 px-3 py-2 text-center text-sm text-muted-foreground">
            <span className="text-neon">You:</span> {heard}
          </p>
        )}
        {(answer || status === "thinking") && (
          <div className="w-full rounded-xl border border-neon/30 bg-background/75 px-3 py-2 text-sm leading-relaxed">
            {status === "thinking" && !answer ? (
              <span className="flex items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-neon" /> Thinking...
              </span>
            ) : (
              <p className="whitespace-pre-wrap text-center">{answer}</p>
            )}
          </div>
        )}
        {errorMsg && <p className="text-center text-xs text-amber-400">{errorMsg}</p>}
        {!active && (
          <p className="text-center text-xs text-muted-foreground">
            Your microphone is used only while the live voice session is running. Speak naturally —
            the tutor waits for you to finish before it replies, and you can talk over it anytime to
            interrupt.
            {!micSupported && (
              <span className="mt-2 block text-amber-400">
                Microphone recording is not supported in this browser.
              </span>
            )}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {active ? (
          <Button
            variant="silver"
            size="sm"
            onClick={() => {
              if (status === "speaking") bargeIn();
              else end();
            }}
          >
            <Square className="mr-2 size-4" />
            {status === "speaking" ? "Interrupt" : "End session"}
          </Button>
        ) : (
          <Button variant="hero" size="sm" onClick={() => void start()} disabled={!micSupported}>
            <Mic className="mr-2 size-4" />
            Start talking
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
      </div>

      {voiceOn && (
        <div className="w-full max-w-sm">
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
    </div>
  );
}
