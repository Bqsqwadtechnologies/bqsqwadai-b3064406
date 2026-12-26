/**
 * BQ-Codron Console (A2 + A3): live output of the running dev server. Lines
 * with an error and a file location are clickable and open the file at that
 * line. Refreshes every few seconds while visible. Same action ("console") on
 * Android.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  TerminalSquare,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { problemForLine, type CodronConsole } from "@/lib/codron-diagnostics";
import { ProblemList } from "./ProblemsPanel";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

export function ConsolePanel({
  act,
  active,
  onOpen,
}: {
  act: Act;
  active: boolean;
  onOpen: (path: string, line: number) => void;
}) {
  const [data, setData] = useState<CodronConsole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(true);
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const r = await act({ action: "console", lines: 300 });
      setData(r.console as CodronConsole);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the console.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [act]);

  useEffect(() => {
    if (!active) return;
    void load();
    if (!live) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 4000);
    return () => window.clearInterval(t);
  }, [active, live, load]);

  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [data, follow]);

  const errors = data?.problems.filter((p) => p.severity === "error") ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 py-2">
        <TerminalSquare className="h-4 w-4 text-primary" />
        <span className="text-sm font-medium">Console</span>
        <span className="text-xs text-muted-foreground">
          {data?.log
            ? `Output from your running app${data.updatedAt ? ` · updated ${new Date(data.updatedAt).toLocaleTimeString()}` : ""}`
            : "Output from your running app appears here."}
        </span>
        <div className="ml-auto flex gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setLive((v) => !v)}
            aria-pressed={live}
          >
            {live ? <Pause className="mr-1 h-3.5 w-3.5" /> : <Play className="mr-1 h-3.5 w-3.5" />}
            {live ? "Pause" : "Live"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setFollow((v) => !v)}
            aria-pressed={follow}
          >
            <ArrowDownToLine className="mr-1 h-3.5 w-3.5" />
            {follow ? "Following" : "Follow"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={busy}>
            {busy ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1 h-3.5 w-3.5" />
            )}
            Refresh
          </Button>
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {errors.length > 0 && (
        <details open className="rounded-xl border border-red-500/30 bg-red-500/5 p-2">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-red-600 dark:text-red-400">
            <AlertCircle className="h-4 w-4" />
            {errors.length} error{errors.length === 1 ? "" : "s"} found — tap one to open the file
          </summary>
          <div className="mt-2">
            <ProblemList problems={errors} onOpen={onOpen} compact />
          </div>
        </details>
      )}
      {!data && !error ? (
        <div className="m-auto text-sm text-muted-foreground">Loading console…</div>
      ) : data && !data.log ? (
        <div className="m-auto max-w-sm text-center text-sm text-muted-foreground">
          Nothing is running yet. Start your app from the Preview tab or ask BQ-Codron to run it,
          and its output will show here.
        </div>
      ) : (
        <div
          ref={box}
          className="min-h-0 flex-1 overflow-auto rounded-xl border bg-zinc-950 p-3 font-mono text-[12px] leading-5 text-zinc-200"
          onScroll={(e) => {
            const el = e.currentTarget;
            const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
            if (!atEnd && follow) setFollow(false);
          }}
          role="log"
          aria-live="off"
        >
          {data?.lines.map((line, i) => {
            const p = problemForLine(line);
            if (!p)
              return (
                <div key={i} className="whitespace-pre-wrap break-words">
                  {line || " "}
                </div>
              );
            return (
              <button
                key={i}
                type="button"
                onClick={() => onOpen(p.file, p.line)}
                className={`block w-full whitespace-pre-wrap break-words text-left underline decoration-dotted underline-offset-2 hover:bg-white/5 ${p.severity === "error" ? "text-red-400" : "text-amber-300"}`}
                title={`Open ${p.file} at line ${p.line}`}
              >
                {line}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
