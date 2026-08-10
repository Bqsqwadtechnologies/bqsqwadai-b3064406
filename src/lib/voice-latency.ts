/**
 * BQ Sqwad AI — Live voice latency instrumentation.
 *
 * Every live turn records where its time actually went, so the real bottleneck
 * is visible instead of guessed. Purely in-memory + observable; nothing is sent
 * anywhere and no user audio or text is stored beyond the spoken length.
 */
export type TurnMark =
  | "speech_end" // VAD decided the user finished
  | "wav_encoded" // utterance packed for upload
  | "transcript" // /api/transcribe returned
  | "request_sent" // /api/voice-turn POSTed
  | "first_token" // first streamed character of the reply
  | "first_audio" // first spoken audio actually started
  | "reply_complete" // model finished generating
  | "speech_complete"; // playback of the whole reply finished

export type TurnTrace = {
  id: number;
  startedAt: number;
  /** ms from turn start for each milestone that was reached. */
  marks: Partial<Record<TurnMark, number>>;
  vision: boolean;
  fastMode: boolean;
  language: string;
  /** Length of the spoken question, never its content. */
  questionChars: number;
  replyChars: number;
  error?: string;
};

const MAX_TRACES = 25;
let traces: TurnTrace[] = [];
let seq = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function subscribeVoiceLatency(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getVoiceLatencyTraces(): TurnTrace[] {
  return traces;
}

export function clearVoiceLatency() {
  traces = [];
  emit();
}

function debugEnabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem("bq.voice.debug") === "1";
  } catch {
    return false;
  }
}

export type TurnTracker = {
  trace: TurnTrace;
  mark: (name: TurnMark) => void;
  meta: (patch: Partial<Pick<TurnTrace, "vision" | "questionChars" | "replyChars" | "error">>) => void;
  finish: () => void;
};

/** Start timing one live turn. Cheap enough to run on every turn in production. */
export function startTurnTrace(init: {
  fastMode: boolean;
  language: string;
  vision?: boolean;
}): TurnTracker {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const trace: TurnTrace = {
    id: (seq += 1),
    startedAt: now,
    marks: {},
    vision: init.vision ?? false,
    fastMode: init.fastMode,
    language: init.language,
    questionChars: 0,
    replyChars: 0,
  };
  traces = [trace, ...traces].slice(0, MAX_TRACES);
  emit();

  const since = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) - now;

  return {
    trace,
    mark(name) {
      if (trace.marks[name] === undefined) {
        trace.marks[name] = Math.round(since());
        emit();
      }
    },
    meta(patch) {
      Object.assign(trace, patch);
      emit();
    },
    finish() {
      emit();
      if (debugEnabled()) {
        console.info(
          `[bq-voice] turn #${trace.id} (${trace.fastMode ? "fast" : "standard"}${trace.vision ? " · vision" : ""})`,
          trace.marks,
        );
      }
    },
  };
}

/** The headline numbers: what the user actually feels. */
export function summarize(trace: TurnTrace) {
  return {
    transcription: trace.marks.transcript ?? null,
    firstToken: trace.marks.first_token ?? null,
    firstAudio: trace.marks.first_audio ?? null,
    total: trace.marks.speech_complete ?? trace.marks.reply_complete ?? null,
  };
}

export function averages(list: TurnTrace[] = traces) {
  const pick = (fn: (t: TurnTrace) => number | null) => {
    const values = list.map(fn).filter((v): v is number => typeof v === "number");
    if (!values.length) return null;
    return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  };
  return {
    transcription: pick((t) => summarize(t).transcription),
    firstToken: pick((t) => summarize(t).firstToken),
    firstAudio: pick((t) => summarize(t).firstAudio),
    turns: list.length,
  };
}
