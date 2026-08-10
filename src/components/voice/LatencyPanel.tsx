/**
 * Live voice latency diagnostics — where the time actually goes.
 * Read-only, in-memory, this device only.
 */
import { useSyncExternalStore } from "react";
import {
  averages,
  clearVoiceLatency,
  getVoiceLatencyTraces,
  subscribeVoiceLatency,
  summarize,
} from "@/lib/voice-latency";
import { Button } from "@/components/ui/button";

const ms = (value: number | null) => (value === null ? "—" : `${value} ms`);

export function LatencyPanel() {
  const traces = useSyncExternalStore(subscribeVoiceLatency, getVoiceLatencyTraces, () => []);
  const avg = averages(traces);

  return (
    <div className="space-y-3 rounded-2xl border border-border/60 bg-background/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Voice response timings</h3>
        <Button variant="ghost" size="sm" onClick={clearVoiceLatency} disabled={!traces.length}>
          Clear
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl border border-border/50 p-2">
          <p className="text-muted-foreground">To transcript</p>
          <p className="mt-1 font-semibold tabular-nums">{ms(avg.transcription)}</p>
        </div>
        <div className="rounded-xl border border-border/50 p-2">
          <p className="text-muted-foreground">To first word</p>
          <p className="mt-1 font-semibold tabular-nums">{ms(avg.firstToken)}</p>
        </div>
        <div className="rounded-xl border border-border/50 p-2">
          <p className="text-muted-foreground">To first audio</p>
          <p className="mt-1 font-semibold tabular-nums">{ms(avg.firstAudio)}</p>
        </div>
      </div>
      {traces.length ? (
        <ul className="space-y-1 text-[11px] text-muted-foreground">
          {traces.slice(0, 6).map((trace) => {
            const s = summarize(trace);
            return (
              <li key={trace.id} className="flex flex-wrap gap-x-3 tabular-nums">
                <span className="text-foreground">#{trace.id}</span>
                <span>transcript {ms(s.transcription)}</span>
                <span>first word {ms(s.firstToken)}</span>
                <span>first audio {ms(s.firstAudio)}</span>
                {trace.vision && <span className="text-neon">vision</span>}
                {trace.error && <span className="text-destructive">{trace.error}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          Start a live voice session — each spoken turn is timed here so slow stages are obvious.
        </p>
      )}
    </div>
  );
}
