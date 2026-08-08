import { DEFAULT_VOICE_ID } from "./voices";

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

/* -------------------------------------------------------------------------- */
/* Voice output — AI voices with on-device fallback                            */
/* -------------------------------------------------------------------------- */

/**
 * The voice every feature speaks with. Set once from the signed-in profile (or
 * the local preference before sign-in) so Live Voice, Live Camera and the
 * translator all stay in sync without threading the id through every call.
 */
let activeVoiceId: string = DEFAULT_VOICE_ID;
/** Optional business brand-voice context for `custom:` selections. */
let brandVoiceAuth: { idToken: string; assistantId: string } | null = null;

export function setPreferredVoice(voiceId: string | null | undefined) {
  activeVoiceId = voiceId?.trim() || DEFAULT_VOICE_ID;
}

export function getPreferredVoice(): string {
  return activeVoiceId;
}

export function setBrandVoiceAuth(auth: { idToken: string; assistantId: string } | null) {
  brandVoiceAuth = auth;
}

/** Set to false after the server reports no TTS engine, so we stop retrying. */
let aiVoiceAvailable = true;
let currentAudio: HTMLAudioElement | null = null;
/** In-flight TTS fetch, aborted the instant the user interrupts. */
let currentClipFetch: AbortController | null = null;
/**
 * Bumped by every cancel so a clip that was already in flight can never start
 * playing after the user has interrupted (the single biggest source of the AI
 * "talking over" the user).
 */
let speechEpoch = 0;

export function cancelSpeech() {
  if (typeof window === "undefined") return;
  speechEpoch += 1;
  if (currentClipFetch) {
    currentClipFetch.abort();
    currentClipFetch = null;
  }
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.src = "";
    currentAudio = null;
  }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

/** Legacy on-device voice — the fallback when AI voices are unavailable. */
function speakOnDevice(text: string, opts: { rate?: number; lang?: string }): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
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

/** Fetch one AI-voiced utterance, or null when the server has no engine. */
async function fetchVoiceClip(
  text: string,
  voiceId: string,
  lang?: string,
  signal?: AbortSignal,
): Promise<Blob | null> {
  const body: Record<string, unknown> = { text, voiceId, lang };
  if (voiceId.startsWith("custom:") && brandVoiceAuth) {
    body.idToken = brandVoiceAuth.idToken;
    body.assistantId = brandVoiceAuth.assistantId;
  }
  const response = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (response.status === 503) {
    aiVoiceAvailable = false;
    return null;
  }
  if (!response.ok) return null;
  return response.blob();
}

/**
 * Speak text with the selected AI voice and resolve when playback finishes.
 * Falls back to the device voice if the AI voice cannot be produced, so voice
 * features keep working offline and on unsupported plans/browsers.
 */
let sharedMeterCtx: AudioContext | null = null;

/**
 * Attach a lightweight amplitude meter to a playing <audio> element (used to
 * drive waveform / avatar lip-sync visuals). Returns a cleanup function.
 * Safe no-op when the Web Audio API is unavailable.
 */
function attachPlaybackMeter(audio: HTMLAudioElement, onLevel: (level: number) => void) {
  if (typeof window === "undefined") return () => undefined;
  const AudioCtx = (window as any).AudioContext ?? (window as any).webkitAudioContext;
  if (!AudioCtx) return () => undefined;
  try {
    const ctx: AudioContext = (sharedMeterCtx ??= new AudioCtx() as AudioContext);
    const source = ctx.createMediaElementSource(audio);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    // Must reach the destination or the element would otherwise be captured
    // silently by the Web Audio graph.
    analyser.connect(ctx.destination);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const interval = window.setInterval(() => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const v = (data[i]! - 128) / 128;
        sum += v * v;
      }
      onLevel(Math.min(1, Math.sqrt(sum / data.length) * 4.5));
    }, 60);
    return () => {
      window.clearInterval(interval);
      onLevel(0);
      try {
        source.disconnect();
        analyser.disconnect();
      } catch {
        /* already disconnected */
      }
    };
  } catch {
    return () => undefined;
  }
}

export async function speakText(
  text: string,
  opts: {
    rate?: number;
    lang?: string;
    voiceId?: string | null;
    /** Fires ~every 60ms with 0..1 playback amplitude — drives live visuals. */
    onLevel?: (level: number) => void;
  } = {},
): Promise<void> {
  if (typeof window === "undefined" || !text.trim()) return;
  cancelSpeech();

  const voiceId = opts.voiceId?.trim() || activeVoiceId;
  const epoch = speechEpoch;
  if (aiVoiceAvailable) {
    try {
      const controller = new AbortController();
      currentClipFetch = controller;
      const clip = await fetchVoiceClip(text, voiceId, opts.lang, controller.signal);
      if (currentClipFetch === controller) currentClipFetch = null;
      // The user interrupted while the clip was being fetched — drop it.
      if (epoch !== speechEpoch) return;
      if (clip && clip.size > 0) {
        const url = URL.createObjectURL(clip);
        const audio = new Audio(url);
        audio.playbackRate = opts.rate ?? 1;
        currentAudio = audio;
        const stopMeter = opts.onLevel ? attachPlaybackMeter(audio, opts.onLevel) : null;
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            stopMeter?.();
            URL.revokeObjectURL(url);
            if (currentAudio === audio) currentAudio = null;
            resolve();
          };
          audio.onended = finish;
          audio.onerror = finish;
          void audio.play().catch(finish);
        });
        return;
      }
    } catch {
      if (epoch !== speechEpoch) return; // aborted by an interruption
      /* network failure — fall through to the device voice */
    }
  }
  if (epoch !== speechEpoch) return;
  await speakOnDevice(text, opts);
}

/** True when AI voices have not been ruled out by the server this session. */
export function aiVoiceEnabled() {
  return aiVoiceAvailable;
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

/**
 * Microphone constraints tuned for full-duplex voice: acoustic echo
 * cancellation, noise suppression and automatic gain control, on a single
 * mono channel so speaker output is filtered out of the mic input.
 */
export const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};
