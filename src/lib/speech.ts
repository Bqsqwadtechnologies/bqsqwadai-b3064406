import { DEFAULT_VOICE_ID } from "./voices";
import { getFirebaseAuth } from "./firebase";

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
/* Voice output — one centralised, queue-based playback engine                 */
/* -------------------------------------------------------------------------- */
/**
 * Every AI feature speaks through this single engine. A response is split into
 * safe segments, queued, and played back-to-back so a long answer is spoken
 * from the first sentence to the last one — no timers, character caps, chunk
 * boundaries or re-renders can cut it off. Playback exposes start / pause /
 * resume / stop / replay plus an observable state for stable UI controls.
 */

/**
 * The voice every feature speaks with. Set once from the signed-in profile (or
 * the local preference before sign-in) so Live Voice, Live Camera and the
 * translator all stay in sync without threading the id through every call.
 */
let activeVoiceId: string = DEFAULT_VOICE_ID;

// SSR Safe: Initialise from localStorage only in the browser.
if (typeof window !== "undefined") {
  try {
    const stored = localStorage.getItem("bq.settings.voiceId");
    if (stored) activeVoiceId = stored;
  } catch (e) {
    /* ignore storage errors */
  }
}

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

/* ------------------------------ speech state ------------------------------ */

export type SpeechStatus =
  | "idle"
  | "loading"
  | "speaking"
  | "paused"
  | "stopped"
  | "completed"
  | "error";

export type SpeechState = {
  status: SpeechStatus;
  /** Playback session id — a new response always starts a new session. */
  sessionId: number;
  /** 1-based index of the segment currently being spoken. */
  segment: number;
  /** Total queued segments for the current response. */
  segments: number;
  /** Full text of the current response (used by Replay). */
  text: string;
  error: string | null;
  voiceId: string;
  rate: number;
};

let speechState: SpeechState = {
  status: "idle",
  sessionId: 0,
  segment: 0,
  segments: 0,
  text: "",
  error: null,
  voiceId: DEFAULT_VOICE_ID,
  rate: 1,
};

const listeners = new Set<() => void>();

function setState(patch: Partial<SpeechState>) {
  speechState = { ...speechState, ...patch };
  listeners.forEach((fn) => fn());
}

export function subscribeSpeech(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSpeechState(): SpeechState {
  return speechState;
}

/** Set to false after the server reports no TTS engine, so we stop retrying. */
let aiVoiceAvailable = true;
let currentAudio: HTMLAudioElement | null = null;
/** In-flight TTS fetch, aborted the instant the user interrupts. */
let currentClipFetch: AbortController | null = null;
/** Every in-flight streaming TTS fetch, aborted together on interrupt. */
const inflightFetches = new Set<AbortController>();
/**
 * Reading speed for AI voice output. Slightly faster than conversational
 * speech so the assistant feels responsive; tune here (1.2–1.4 is natural).
 */
export const DEFAULT_TTS_RATE = 1.25;
/**
 * Bumped by every cancel so a clip that was already in flight can never start
 * playing after the user has interrupted (the single biggest source of the AI
 * "talking over" the user).
 */
let speechEpoch = 0;
/** Resolve/clear hooks for the segment currently playing (used by stop). */
let abandonCurrentSegment: (() => void) | null = null;

export function cancelSpeech() {
  if (typeof window === "undefined") return;
  speechEpoch += 1;
  if (currentClipFetch) {
    currentClipFetch.abort();
    currentClipFetch = null;
  }
  inflightFetches.forEach((controller) => controller.abort());
  inflightFetches.clear();
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.src = "";
    currentAudio = null;
  }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  abandonCurrentSegment?.();
  abandonCurrentSegment = null;
}

/** Intentional Stop — cancels playback and reports the stopped state. */
export function stopSpeech() {
  cancelSpeech();
  if (speechState.status !== "idle") setState({ status: "stopped" });
}

export function pauseSpeech() {
  if (typeof window === "undefined") return;
  if (speechState.status !== "speaking" && speechState.status !== "loading") return;
  if (currentAudio) currentAudio.pause();
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.pause();
    } catch {
      /* unsupported */
    }
  }
  setState({ status: "paused" });
}

export function resumeSpeech() {
  if (typeof window === "undefined") return;
  if (speechState.status !== "paused") return;
  if (currentAudio) void currentAudio.play().catch(() => undefined);
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.resume();
    } catch {
      /* unsupported */
    }
  }
  setState({ status: "speaking" });
}

/** Speak the current response again from its very first sentence. */
export function replaySpeech(): Promise<void> {
  const { text, voiceId, rate } = speechState;
  if (!text) return Promise.resolve();
  return speakText(text, { voiceId, rate });
}

/* ---------------------------- text segmentation --------------------------- */

/** Comfortably below the provider's per-request input cap. */
const SEGMENT_CHARS = 700;
/** Chrome/Safari on-device synthesis truncates long utterances. */
const DEVICE_SEGMENT_CHARS = 200;

/**
 * Split a response into safe speech segments at natural boundaries
 * (paragraph → sentence → word), never dropping or duplicating text.
 */
export function segmentSpeech(text: string, maxChars = SEGMENT_CHARS): string[] {
  const pieces = text
    .split(/\n+/)
    .flatMap((para) => para.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  let current = "";
  const flush = () => {
    if (current.trim()) out.push(current.trim());
    current = "";
  };
  for (const piece of pieces) {
    if (piece.length > maxChars) {
      flush();
      const words = piece.split(/\s+/);
      let buf = "";
      for (const word of words) {
        if (buf && buf.length + word.length + 1 > maxChars) {
          out.push(buf);
          buf = word;
        } else {
          buf = buf ? `${buf} ${word}` : word;
        }
      }
      if (buf) out.push(buf);
      continue;
    }
    if (current && current.length + piece.length + 1 > maxChars) flush();
    current = current ? `${current} ${piece}` : piece;
  }
  flush();
  return out;
}

/**
 * Resolves once the browser's voice engine has loaded its voices (or after a
 * short grace period — some browsers never fire voiceschanged). Speaking
 * before this point is silently dropped on several mobile browsers.
 */
let deviceVoiceReady: Promise<void> | null = null;
function waitForDeviceVoice(): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
  if (window.speechSynthesis.getVoices().length > 0) return Promise.resolve();
  deviceVoiceReady ??= new Promise<void>((resolve) => {
    const done = () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", done);
      resolve();
    };
    window.speechSynthesis.addEventListener?.("voiceschanged", done);
    setTimeout(done, 1500);
  });
  return deviceVoiceReady;
}

/** Legacy on-device voice — the fallback when AI voices are unavailable. */
async function speakOnDeviceSegment(text: string, opts: { rate?: number; lang?: string }): Promise<void> {
  await waitForDeviceVoice();
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = opts.rate ?? 1.05;
    if (opts.lang) utterance.lang = opts.lang;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      abandonCurrentSegment = null;
      resolve();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    abandonCurrentSegment = finish;
    window.speechSynthesis.speak(utterance);
  });
}

/**
 * On-device playback of one queue segment: split further so mobile browsers
 * cannot truncate a long utterance, and wait for each part in order.
 */
async function speakOnDevice(text: string, opts: { rate?: number; lang?: string }) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const epoch = speechEpoch;
  for (const part of segmentSpeech(text, DEVICE_SEGMENT_CHARS)) {
    if (epoch !== speechEpoch) return;
    await waitWhilePaused(epoch);
    if (epoch !== speechEpoch) return;
    await speakOnDeviceSegment(part, opts);
  }
}

/** Block until the user resumes (or stops) — keeps queue position intact. */
async function waitWhilePaused(epoch: number) {
  while (speechState.status === "paused" && epoch === speechEpoch) {
    await new Promise((r) => window.setTimeout(r, 120));
  }
}

/** Fetch one AI-voiced utterance, or null when the server has no engine. */
async function fetchVoiceClip(
  text: string,
  voiceId: string,
  lang?: string,
  signal?: AbortSignal,
): Promise<Blob | null> {
  const user = getFirebaseAuth().currentUser;
  if (!user) return null; // Anonymous visitors use the on-device voice only.
  const body: Record<string, unknown> = {
    text,
    voiceId,
    lang,
    idToken: await user.getIdToken(),
  };
  if (voiceId.startsWith("custom:") && brandVoiceAuth) {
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

type SpeakOptions = {
  rate?: number;
  lang?: string;
  voiceId?: string | null;
  /** Fires ~every 60ms with 0..1 playback amplitude — drives live visuals. */
  onLevel?: (level: number) => void;
};

/** Play one already-fetched clip to its end. Resolves false if it could not play. */
function playClip(clip: Blob, opts: SpeakOptions, epoch: number): Promise<boolean> {
  const url = URL.createObjectURL(clip);
  const audio = new Audio(url);
  audio.preload = "auto";
  audio.playbackRate = opts.rate ?? 1;
  currentAudio = audio;
  const stopMeter = opts.onLevel ? attachPlaybackMeter(audio, opts.onLevel) : null;
  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      stopMeter?.();
      URL.revokeObjectURL(url);
      if (currentAudio === audio) currentAudio = null;
      if (abandonCurrentSegment) abandonCurrentSegment = null;
      resolve(ok);
    };
    abandonCurrentSegment = () => finish(false);
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    void audio.play().catch(() => {
      // Autoplay refusal or an interruption — treat as a failed segment so the
      // caller can recover on-device instead of losing the remaining text.
      if (epoch === speechEpoch) finish(false);
      else finish(true);
    });
  });
}

/**
 * Speak a full AI response with the selected voice and resolve when the LAST
 * segment has finished. Long answers are queued segment by segment (with the
 * next clip prefetched during playback) so nothing is cut off, skipped or
 * repeated. Falls back to the on-device voice per segment.
 */
export async function speakText(text: string, opts: SpeakOptions = {}): Promise<void> {
  if (typeof window === "undefined" || !text.trim()) return;
  // A new response always ends the previous session first — never two at once.
  cancelSpeech();

  const voiceId = opts.voiceId?.trim() || activeVoiceId;
  const epoch = speechEpoch;
  const queue = segmentSpeech(text.trim());
  setState({
    status: "loading",
    sessionId: epoch,
    segment: 0,
    segments: queue.length,
    text: text.trim(),
    error: null,
    voiceId,
    rate: opts.rate ?? 1,
  });

  const fetchSegment = async (index: number): Promise<Blob | null> => {
    const segment = queue[index];
    if (!segment || !aiVoiceAvailable) return null;
    try {
      const controller = new AbortController();
      currentClipFetch = controller;
      const clip = await fetchVoiceClip(segment, voiceId, opts.lang, controller.signal);
      if (currentClipFetch === controller) currentClipFetch = null;
      return clip && clip.size > 0 ? clip : null;
    } catch {
      return null;
    }
  };

  let pending: Promise<Blob | null> | null = fetchSegment(0);

  for (let i = 0; i < queue.length; i += 1) {
    if (epoch !== speechEpoch) return; // user stopped / a new response started
    await waitWhilePaused(epoch);
    if (epoch !== speechEpoch) return;

    const clip = await (pending ?? fetchSegment(i));
    if (epoch !== speechEpoch) return;
    // Prefetch the next segment so playback stays seamless.
    pending = i + 1 < queue.length ? fetchSegment(i + 1) : null;

    setState({ status: "speaking", segment: i + 1 });
    let ok = false;
    if (clip) ok = await playClip(clip, opts, epoch);
    if (epoch !== speechEpoch) return;
    if (!ok) {
      // Recover exactly where we are — the remaining text is never lost.
      await speakOnDevice(queue[i]!, opts);
      if (epoch !== speechEpoch) return;
    }
  }

  if (epoch === speechEpoch) setState({ status: "completed", segment: queue.length });
}

/** True when AI voices have not been ruled out by the server this session. */
export function aiVoiceEnabled() {
  return aiVoiceAvailable;
}

/* --------------------------- streaming playback --------------------------- */

/**
 * A live speech stream: text is pushed in as the model generates it and the
 * voice starts on the first safe chunk, with the next clips fetched while the
 * current one plays. One clip at a time, in order, no gaps, no overlap.
 */
export type SpeechStream = {
  push: (text: string) => void;
  end: () => void;
  /** Resolves once the last queued chunk has finished playing. */
  finished: Promise<void>;
  /** performance.now() of the moment the first audio actually started, or null. */
  readonly firstAudioAt: number | null;
};

/** Start speaking as soon as this much text exists (fast first word). */
const STREAM_MIN_CHARS = 20;
/**
 * The FIRST chunk is what the user waits for, so it is allowed to be short and
 * to break at a clause boundary (comma, colon, dash) — everything after it
 * uses full sentences so the voice never sounds chopped up.
 */
const FIRST_CHUNK_MIN_CHARS = 10;
const FIRST_CHUNK_MAX_CHARS = 90;
/** Never wait longer than this for a sentence end before speaking. */
const STREAM_MAX_CHARS = 180;
/** How many chunks are fetched ahead of playback. */
const STREAM_LOOKAHEAD = 3;

export function createSpeechStream(opts: SpeakOptions = {}): SpeechStream {
  // A new response always ends the previous session first — never two at once.
  cancelSpeech();
  const voiceId = opts.voiceId?.trim() || activeVoiceId;
  const rate = opts.rate ?? DEFAULT_TTS_RATE;
  const playOpts: SpeakOptions = { ...opts, rate };
  const epoch = speechEpoch;

  setState({
    status: "loading",
    sessionId: epoch,
    segment: 0,
    segments: 0,
    text: "",
    error: null,
    voiceId,
    rate,
  });

  let buffer = "";
  let full = "";
  let ended = false;
  let spoken = 0;
  let firstAudioAt: number | null = null;
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const queue: Array<{ text: string; clip: Promise<Blob | null> }> = [];
  let wake: (() => void) | null = null;
  const notify = () => {
    const fn = wake;
    wake = null;
    fn?.();
  };

  const fetchClip = (text: string): Promise<Blob | null> => {
    if (!aiVoiceAvailable) return Promise.resolve(null);
    const controller = new AbortController();
    inflightFetches.add(controller);
    return fetchVoiceClip(text, voiceId, opts.lang, controller.signal)
      .then((clip) => (clip && clip.size > 0 ? clip : null))
      .catch(() => null)
      .finally(() => inflightFetches.delete(controller));
  };

  /** Pull the next speakable chunk: sentence first, else a safe word break. */
  const takeChunk = (flush: boolean): string | null => {
    buffer = buffer.replace(/^\s+/, "");
    if (!buffer) return null;
    const first = spoken === 0 && queue.length === 0;
    const minChars = first ? FIRST_CHUNK_MIN_CHARS : STREAM_MIN_CHARS;
    const pattern = /[.!?…](\s|$)/g;
    let match = pattern.exec(buffer);
    while (match) {
      const cut = match.index + match[0].length;
      if (cut >= minChars) return buffer.slice(0, cut).trim();
      match = pattern.exec(buffer);
    }
    if (first) {
      // Clause boundary: lets the voice start on "Okay, ..." instead of waiting
      // for the whole first sentence to finish generating.
      const clause = /[,;:—–](\s)/g;
      let clauseMatch = clause.exec(buffer);
      while (clauseMatch) {
        const cut = clauseMatch.index + 1;
        if (cut >= FIRST_CHUNK_MIN_CHARS) return buffer.slice(0, cut).trim();
        clauseMatch = clause.exec(buffer);
      }
      if (buffer.length >= FIRST_CHUNK_MAX_CHARS) {
        const cut = buffer.lastIndexOf(" ", FIRST_CHUNK_MAX_CHARS);
        if (cut >= FIRST_CHUNK_MIN_CHARS) return buffer.slice(0, cut).trim();
      }
    }
    if (buffer.length >= STREAM_MAX_CHARS) {
      const cut = buffer.lastIndexOf(" ", STREAM_MAX_CHARS);
      if (cut >= STREAM_MIN_CHARS) return buffer.slice(0, cut).trim();
    }
    if (flush) return buffer.trim();
    return null;
  };

  const pump = () => {
    while (queue.length < STREAM_LOOKAHEAD) {
      const chunk = takeChunk(ended);
      if (!chunk) break;
      buffer = buffer.slice(chunk.length).replace(/^\s+/, "");
      queue.push({ text: chunk, clip: fetchClip(chunk) });
    }
    if (queue.length) {
      setState({ segments: spoken + queue.length });
      notify();
    }
  };

  const finished = (async () => {
    while (true) {
      if (epoch !== speechEpoch) return;
      await waitWhilePaused(epoch);
      if (epoch !== speechEpoch) return;
      if (!queue.length) {
        if (ended && !buffer.trim()) break;
        pump();
        if (!queue.length) {
          await new Promise<void>((resolve) => {
            wake = resolve;
            window.setTimeout(resolve, 60);
          });
          continue;
        }
      }
      const item = queue.shift()!;
      pump();
      spoken += 1;
      setState({ status: "speaking", segment: spoken });
      const clip = await item.clip;
      if (epoch !== speechEpoch) return;
      let ok = false;
      if (clip) {
        if (firstAudioAt === null) firstAudioAt = now();
        ok = await playClip(clip, playOpts, epoch);
      }
      if (epoch !== speechEpoch) return;
      if (!ok) {
        // A failed chunk never kills the response — recover on-device.
        if (firstAudioAt === null) firstAudioAt = now();
        await speakOnDevice(item.text, playOpts);
        if (epoch !== speechEpoch) return;
      }
    }
    if (epoch === speechEpoch) {
      setState({ status: "completed", segment: spoken, segments: spoken });
    }
  })();

  return {
    push(text: string) {
      if (!text || ended || epoch !== speechEpoch) return;
      buffer += text;
      full += text;
      setState({ text: full.trim() });
      pump();
    },
    end() {
      ended = true;
      pump();
      notify();
    },
    finished,
    get firstAudioAt() {
      return firstAudioAt;
    },
  };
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
