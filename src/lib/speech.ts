/**
 * Browser speech helpers shared by the Live Camera and Live Voice assistants.
 * All APIs are guarded so SSR and unsupported browsers degrade gracefully.
 */

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
};

export function createRecognition(lang = "en-US"): SpeechRecognitionLike | null {
  if (typeof window === "undefined") return null;
  const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;
  if (!Ctor) return null;
  const recognition: SpeechRecognitionLike = new Ctor();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  return recognition;
}

export function speechSupported() {
  if (typeof window === "undefined") return false;
  return Boolean((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);
}

export function cancelSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
}

/** Speak text and resolve when playback finishes (or immediately if unsupported). */
export function speakText(
  text: string,
  opts: { rate?: number; lang?: string } = {},
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
      resolve();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = opts.rate ?? 1.05;
    if (opts.lang) utterance.lang = opts.lang;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
    // Safety net: some mobile browsers never fire onend.
    window.setTimeout(finish, Math.min(60_000, 2500 + text.length * 80));
  });
}

/**
 * Lightweight voice-activity meter built on the Web Audio API. Returns a stop
 * function; `onLevel` receives a 0..1 loudness value roughly every 100ms.
 */
export function createVoiceMeter(stream: MediaStream, onLevel: (level: number) => void) {
  if (typeof window === "undefined") return () => undefined;
  const AudioCtx = (window as any).AudioContext ?? (window as any).webkitAudioContext;
  if (!AudioCtx) return () => undefined;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount);
  const interval = window.setInterval(() => {
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i += 1) {
      const v = (data[i]! - 128) / 128;
      sum += v * v;
    }
    onLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
  }, 100);
  return () => {
    window.clearInterval(interval);
    try {
      source.disconnect();
      analyser.disconnect();
      void ctx.close();
    } catch {
      /* already closed */
    }
  };
}

/** Microphone constraints tuned to cut background noise and speaker echo. */
export const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};
