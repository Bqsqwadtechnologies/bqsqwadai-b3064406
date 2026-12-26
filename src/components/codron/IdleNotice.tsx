import { useCallback, useEffect, useRef, useState } from "react";
import { Coffee, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCountdown, idleState, type IdlePhase } from "@/lib/codron-idle";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

/** Tracks real input on the page (A15). Live panels pause when phase is "idle". */
export function useCodronIdle() {
  const last = useRef(Date.now());
  const [state, setState] = useState<{ phase: IdlePhase; secondsLeft: number }>({
    phase: "active",
    secondsLeft: 600,
  });
  const touch = useCallback(() => {
    last.current = Date.now();
    setState((s) => (s.phase === "active" ? s : idleState(last.current, Date.now())));
  }, []);
  useEffect(() => {
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    // Typing alone should count; pointer moves are throttled by the 1 s tick.
    let moved = false;
    const onMove = () => (moved = true);
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    window.addEventListener("pointermove", onMove, { passive: true });
    const t = window.setInterval(() => {
      if (moved && document.visibilityState === "visible") {
        moved = false;
        last.current = Date.now();
      }
      setState((prev) => {
        const next = idleState(last.current, Date.now());
        return prev.phase === next.phase && Math.abs(prev.secondsLeft - next.secondsLeft) < 1
          ? prev
          : next;
      });
    }, 1000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      window.removeEventListener("pointermove", onMove);
      window.clearInterval(t);
    };
  }, [touch]);
  return { ...state, touch };
}

/** Banner shown before and after the workspace pauses on its own. */
export function IdleNotice({
  phase,
  secondsLeft,
  act,
  onResumed,
}: {
  phase: IdlePhase;
  secondsLeft: number;
  act: Act;
  onResumed: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (phase === "active") return null;
  const keep = async () => {
    setBusy(true);
    setError(null);
    try {
      await act({ action: "keepalive" });
      onResumed();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not wake the workspace. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const warning = phase === "warning";
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-3 border-b px-4 py-2 text-sm ${
        warning ? "bg-amber-500/10 text-amber-900 dark:text-amber-200" : "bg-muted"
      }`}
    >
      <Coffee className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        {warning
          ? `Still there? This workspace pauses in ${formatCountdown(secondsLeft)} to save your credits. Your files stay safe.`
          : "Nobody has used this workspace for a while, so it may have paused to save your credits. Your files are safe."}
        {error ? <span className="ml-2 text-destructive">{error}</span> : null}
      </span>
      <Button size="sm" variant={warning ? "default" : "secondary"} disabled={busy} onClick={keep}>
        {busy ? (
          <Loader2 className="mr-1 h-4 w-4 animate-spin" />
        ) : warning ? null : (
          <Play className="mr-1 h-4 w-4" />
        )}
        {warning ? "Keep working" : "Resume"}
      </Button>
    </div>
  );
}
