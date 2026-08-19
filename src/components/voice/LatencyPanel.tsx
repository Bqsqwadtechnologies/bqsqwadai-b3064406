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
    <div className="space-y-6 rounded-3xl border-2 border-white/10 bg-white/5 p-6 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h3 className="text-2xl font-black text-white tracking-tight uppercase">Response Timings</h3>
        <Button variant="ghost" size="xl" onClick={clearVoiceLatency} disabled={!traces.length} className="h-12 px-6 bg-white/10 text-white hover:bg-white/20 rounded-xl font-black uppercase text-sm tracking-widest">
          Clear
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4 text-center">
        <div className="rounded-2xl border-2 border-white/5 bg-white/5 p-4 transition-colors hover:border-white/10">
          <p className="text-xs font-black text-white/50 uppercase tracking-widest">Transcript</p>
          <p className="mt-2 font-black tabular-nums text-2xl text-white">{ms(avg.transcription)}</p>
        </div>
        <div className="rounded-2xl border-2 border-white/5 bg-white/5 p-4 transition-colors hover:border-white/10">
          <p className="text-xs font-black text-white/50 uppercase tracking-widest">First Word</p>
          <p className="mt-2 font-black tabular-nums text-2xl text-white">{ms(avg.firstToken)}</p>
        </div>
        <div className="rounded-2xl border-2 border-white/5 bg-white/5 p-4 transition-colors hover:border-white/10">
          <p className="text-xs font-black text-white/50 uppercase tracking-widest">Audio Start</p>
          <p className="mt-2 font-black tabular-nums text-2xl text-white">{ms(avg.firstAudio)}</p>
        </div>
      </div>
      {traces.length ? (
        <ul className="space-y-2 text-xs text-muted-foreground pt-2">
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
        <p className="text-sm text-muted-foreground">
          Start a live voice session — each spoken turn is timed here so slow stages are obvious.
        </p>
      )}
    </div>
  );
}
