/**
 * Persistent playback controls for the shared speech engine.
 *
 * The engine lives outside React (`src/lib/speech.ts`), so these controls keep
 * working across re-renders, streaming updates and route changes — playback is
 * never cut off by the UI.
 */
import { useSyncExternalStore } from "react";
import { Pause, Play, RotateCcw, Square } from "lucide-react";
import {
  getSpeechState,
  pauseSpeech,
  replaySpeech,
  resumeSpeech,
  stopSpeech,
  subscribeSpeech,
  type SpeechState,
} from "@/lib/speech";

const SERVER_STATE: SpeechState = {
  status: "idle",
  sessionId: 0,
  segment: 0,
  segments: 0,
  text: "",
  error: null,
  voiceId: "",
  rate: 1,
};

export function useSpeechState(): SpeechState {
  return useSyncExternalStore(subscribeSpeech, getSpeechState, () => SERVER_STATE);
}

export function SpeechControls({ className = "" }: { className?: string }) {
  const state = useSpeechState();
  const active = state.status === "loading" || state.status === "speaking";
  const paused = state.status === "paused";
  const replayable = Boolean(state.text) && !active && !paused;
  if (!active && !paused && !replayable) return null;

  const btn =
    "inline-flex size-7 items-center justify-center rounded-full border border-border/60 text-muted-foreground transition-colors hover:text-foreground";

  return (
    <div
      className={`inline-flex items-center gap-1 rounded-full border border-border/60 bg-background/70 px-1.5 py-1 backdrop-blur-md ${className}`}
    >
      {paused ? (
        <button type="button" className={btn} onClick={resumeSpeech} aria-label="Resume speech">
          <Play className="size-3.5" />
        </button>
      ) : (
        <button
          type="button"
          className={btn}
          onClick={pauseSpeech}
          disabled={!active}
          aria-label="Pause speech"
        >
          <Pause className="size-3.5" />
        </button>
      )}
      <button
        type="button"
        className={btn}
        onClick={stopSpeech}
        disabled={!active && !paused}
        aria-label="Stop speech"
      >
        <Square className="size-3.5" />
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => void replaySpeech()}
        aria-label="Replay speech"
      >
        <RotateCcw className="size-3.5" />
      </button>
      {state.segments > 1 && (active || paused) && (
        <span className="px-1 text-[10px] tabular-nums text-muted-foreground">
          {state.segment}/{state.segments}
        </span>
      )}
    </div>
  );
}
