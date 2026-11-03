import { useCallback, useEffect, useRef, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";

/**
 * Advanced ChatGPT-style dictation: captures raw PCM via the Web Audio API,
 * runs a lightweight RMS-based voice-activity detector, and only uploads a
 * single complete 16kHz mono 16-bit WAV once the user stops speaking (or the
 * user manually stops / a max duration is hit). No partial/streaming chunks
 * are ever sent while the user is still talking.
 */

export type DictationState = "idle" | "recording" | "recorded" | "transcribing" | "error";

export function canApplyDictationResult(state: DictationState, activeSession: number, resultSession: number): boolean {
  return state === "transcribing" && activeSession === resultSession;
}

const TARGET_SAMPLE_RATE = 16000;
const SILENCE_MS = 480; // auto-stop after this much continuous silence following speech (fast response)
const MAX_DURATION_MS = 25_000; // single-session hard stop; no auto-restart
const SPEECH_RMS_THRESHOLD = 0.015; // above this = considered speech
const MIN_WAV_BYTES = 2048;

export function floatTo16BitPCM(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return output;
}

export function downsampleBuffer(
  buffer: Float32Array,
  inRate: number,
  outRate: number,
): Float32Array {
  if (outRate === inRate) return buffer;
  const ratio = inRate / outRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < newLength) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function encodeWav(samples: Int16Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1, offset += 2) {
    view.setInt16(offset, samples[i], true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export interface UseDictationOptions {
  onTranscribed: (text: string) => void;
  onError?: (message: string) => void;
  onSend?: (text: string) => void | Promise<void>;
  /**
   * Manual workflow (main chat): recording only ends when the user taps stop,
   * and the clip is transcribed only when they ask for it — never automatically
   * on silence, and never auto-sent.
   * NOTE: We are now upgrading the "manual" chat to support auto-transcription
   * while keeping it editable.
   */
  manual?: boolean;
  /** If true, transcribes automatically after silence is detected. */
  autoTranscribe?: boolean;
  /** How long to wait for silence before transcribing. */
  silenceThresholdMs?: number;
}

export function useDictation({ 
  onTranscribed, 
  onError, 
  onSend,
  manual = false,
  autoTranscribe = true,
  silenceThresholdMs = SILENCE_MS 
}: UseDictationOptions) {
  const [state, setState] = useState<DictationState>("idle");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [language, setLanguage] = useState<string>("auto");
  const stateRef = useRef<DictationState>("idle");
  const sessionRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const setDictationState = useCallback((next: DictationState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const inputSampleRateRef = useRef(TARGET_SAMPLE_RATE);
  const spokeRef = useRef(false);
  const silenceStartRef = useRef<number | null>(null);
  const startTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const secondsTimerRef = useRef<number | null>(null);
  const stoppingRef = useRef(false);
  /** Manual mode: the finished clip, waiting for the user to transcribe it. */
  const pendingWavRef = useRef<Blob | null>(null);

  const cleanupAudio = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (secondsTimerRef.current !== null) {
      window.clearInterval(secondsTimerRef.current);
      secondsTimerRef.current = null;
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
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const transcribeWav = useCallback(
    async (wav: Blob, sendAfter = false) => {
      const session = ++sessionRef.current;
      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;
      setDictationState("transcribing");
      const timeout = window.setTimeout(() => controller.abort(), 25_000);
      try {
        const formData = new FormData();
        formData.append("file", wav, "recording.wav");
        if (language !== "auto") formData.append("language", language);
        const currentUser = getFirebaseAuth().currentUser;
        if (!currentUser) throw new Error("auth_required: Sign in to transcribe this recording.");
        const token = await currentUser.getIdToken();
        const header = new DataView(await wav.slice(0, 44).arrayBuffer());
        const byteRate = header.getUint32(28, true) || 32_000;
        const dataBytes = header.getUint32(40, true);
        const durationSeconds = Math.max(1, Math.min(120, Math.ceil(dataBytes / byteRate)));
        const res = await fetch("/api/transcribe", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "X-BQ-Audio-Duration-Seconds": String(durationSeconds) },
          body: formData,
          signal: controller.signal,
        });
        const data = await res.json().catch(() => ({ code: "transcription_response_invalid", error: "Transcription failed." }));
        if (!res.ok) {
          const code = typeof data?.code === "string" ? data.code : "transcription_failed";
          throw new Error(code + ": " + (data?.error || "Transcription failed. Please try again."));
        }
        const text = typeof data?.text === "string" ? data.text.trim() : "";
        if (!text) throw new Error("no_speech_detected: Could not hear any speech. Please try again.");
        if (!canApplyDictationResult(stateRef.current, sessionRef.current, session)) return;
        onTranscribed(text);
        if (canApplyDictationResult(stateRef.current, sessionRef.current, session)) {
          pendingWavRef.current = null;
          setDictationState("idle");
        }
        if (sendAfter) await onSend?.(text);
      } catch (error) {
        if (!canApplyDictationResult(stateRef.current, sessionRef.current, session)) return;
        const timedOut = controller.signal.aborted;
        const message = timedOut
          ? "transcription_timeout: Transcription took too long (25 seconds). Retry or discard the recording."
          : error instanceof Error ? error.message : "transcription_failed: Transcription failed. Please try again.";
        setDictationState("error");
        onError?.(message);
      } finally {
        window.clearTimeout(timeout);
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [language, onError, onSend, onTranscribed, setDictationState],
  );

  const finish = useCallback(
    async (cancelled: boolean, sendAfter = false) => {
      if (stoppingRef.current) return;
      stoppingRef.current = true;
      const chunks = chunksRef.current;
      const inRate = inputSampleRateRef.current;
      cleanupAudio();
      chunksRef.current = [];

      if (cancelled) {
        pendingWavRef.current = null;
        setDictationState("idle");
        stoppingRef.current = false;
        return;
      }

      const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
      const merged = new Float32Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      const downsampled = downsampleBuffer(merged, inRate, TARGET_SAMPLE_RATE);
      const pcm = floatTo16BitPCM(downsampled);
      const wav = encodeWav(pcm, TARGET_SAMPLE_RATE);

      if (!spokeRef.current || wav.size < MIN_WAV_BYTES) {
        setDictationState("error");
        onError?.("empty_recording: That recording was empty. Please try speaking again.");
        stoppingRef.current = false;
        return;
      }

      // The visible Transcribe action must transcribe this same recording immediately.
      // Do not park the clip in an intermediate "recorded" state: that state has
      // no active recording controls and previously made the first Transcribe tap
      // appear to do nothing.
      pendingWavRef.current = wav;
      try {
        await transcribeWav(wav, sendAfter);
      } finally {
        stoppingRef.current = false;
      }
    },
    [cleanupAudio, manual, autoTranscribe, onError, transcribeWav, setDictationState],
  );

  /** Manual mode: turn the held recording into editable text. */
  const transcribe = useCallback(() => {
    const wav = pendingWavRef.current;
    if (!wav) return;
    void transcribeWav(wav);
  }, [transcribeWav]);

  /** Manual mode: throw the held recording away. */
  const discard = useCallback(() => {
    sessionRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    cleanupAudio();
    chunksRef.current = [];
    pendingWavRef.current = null;
    setDictationState("idle");
    stoppingRef.current = false;
  }, [cleanupAudio, setDictationState]);

  const stop = useCallback(() => {
    if (state !== "recording") return;
    void finish(false);
  }, [finish, state]);

  const cancel = useCallback(() => {
    if (state === "recording") {
      void finish(true);
      return;
    }
    discard();
  }, [discard, finish, state]);

  const finishAndTranscribe = useCallback((sendAfter = false) => {
    if (stateRef.current !== "recording") return;
    void finish(false, sendAfter);
  }, [finish]);

  const retry = useCallback(() => {
    const wav = pendingWavRef.current;
    if (wav) void transcribeWav(wav);
  }, [transcribeWav]);

  const start = useCallback(async () => {
    if (state !== "idle" && state !== "error") return;
    if (!navigator.mediaDevices?.getUserMedia) {
      onError?.("Microphone recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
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
      chunksRef.current = [];
      spokeRef.current = false;
      silenceStartRef.current = null;
      startTimeRef.current = Date.now();
      stoppingRef.current = false;

      processor.onaudioprocess = (event) => {
        const data = event.inputBuffer.getChannelData(0);
        chunksRef.current.push(new Float32Array(data));
      };

      source.connect(analyser);
      analyser.connect(processor);
      // A ScriptProcessorNode only fires while connected to a destination;
      // route it through a silent gain so nothing is audibly played back.
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      setDictationState("recording");
      setSeconds(0);
      setLevel(0);

      secondsTimerRef.current = window.setInterval(() => {
        setSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 250);

      const buffer = new Uint8Array(analyser.fftSize);
      const tick = () => {
        const analyserNode = analyserRef.current;
        if (!analyserNode) return;
        analyserNode.getByteTimeDomainData(buffer);
        let sumSquares = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const normalized = (buffer[i] - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / buffer.length);
        setLevel(Math.min(1, rms * 6));

        const now = Date.now();
        if (rms >= SPEECH_RMS_THRESHOLD) {
          spokeRef.current = true;
          silenceStartRef.current = null;
        } else if (spokeRef.current && (autoTranscribe || !manual)) {
          // Auto-stop on silence if autoTranscribe is enabled (even in manual mode)
          if (silenceStartRef.current === null) silenceStartRef.current = now;
          else if (now - silenceStartRef.current >= 1200) {
            void finish(false);
            return;
          }
        }

        if (now - startTimeRef.current >= MAX_DURATION_MS) {
          void finish(false);
          return;
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (error) {
      cleanupAudio();
      setDictationState("error");
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        onError?.("Microphone permission was blocked.");
      } else {
        onError?.("Could not start the microphone. Please try again.");
      }
    }
  }, [cleanupAudio, finish, manual, onError, setDictationState, state]);

  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState !== "visible" && stateRef.current === "recording") cancel(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { document.removeEventListener("visibilitychange", onVisibility); sessionRef.current += 1; abortRef.current?.abort(); cleanupAudio(); };
  }, [cancel, cleanupAudio]);

  return { state, level, seconds, language, setLanguage, start, stop, cancel, transcribe, discard, finishAndTranscribe, retry };
}
