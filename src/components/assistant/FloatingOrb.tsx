/**
 * The minimized Live AI: a very small floating BQ Sqwad orb.
 *
 * It carries only what a mini assistant needs — state, tap to open, mic toggle,
 * close — and is deliberately tiny so it never covers the screen. It is
 * draggable so it can be moved out of the way.
 */
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, X } from "lucide-react";

export type OrbState = "idle" | "listening" | "thinking" | "speaking" | "error";

const RING: Record<OrbState, string> = {
  idle: "ring-border/70",
  listening: "ring-emerald-400",
  thinking: "ring-amber-400",
  speaking: "ring-neon",
  error: "ring-destructive",
};

const LABEL: Record<OrbState, string> = {
  idle: "BQ Sqwad AI — idle",
  listening: "BQ Sqwad AI — listening",
  thinking: "BQ Sqwad AI — thinking",
  speaking: "BQ Sqwad AI — speaking",
  error: "BQ Sqwad AI — needs attention",
};

export function FloatingOrb({
  state,
  micOn,
  getLevel,
  onExpand,
  onToggleMic,
  onClose,
}: {
  state: OrbState;
  micOn: boolean;
  getLevel?: () => number;
  onExpand: () => void;
  onToggleMic: () => void;
  onClose: () => void;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [level, setLevel] = useState(0);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  // Idle costs nothing: the level poll only runs while the orb is live.
  useEffect(() => {
    if (!getLevel || (state !== "listening" && state !== "speaking")) {
      setLevel(0);
      return;
    }
    const id = window.setInterval(() => setLevel(getLevel()), 120);
    return () => window.clearInterval(id);
  }, [getLevel, state]);

  const onPointerDown = (event: React.PointerEvent) => {
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    dragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    target.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
    if (event.buttons === 0 && event.pointerType === "mouse") return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    setPos({
      x: Math.min(Math.max(8, event.clientX - drag.dx), w - 72),
      y: Math.min(Math.max(8, event.clientY - drag.dy), h - 72),
    });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const style = pos ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" } : undefined;

  return (
    <div
      className="fixed bottom-24 right-4 z-[60] touch-none select-none"
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <div className="relative">
        <button
          type="button"
          onClick={onExpand}
          aria-label={`${LABEL[state]} — tap to open`}
          className={`grid size-14 place-items-center rounded-full border border-border/60 bg-background/85 ring-2 backdrop-blur-xl transition-all ${RING[state]} ${
            state === "speaking" || state === "listening" ? "shadow-[0_0_24px_hsl(var(--neon)/0.35)]" : ""
          }`}
          style={
            state === "speaking" || state === "listening"
              ? { transform: `scale(${1 + Math.min(0.12, level * 0.18)})` }
              : undefined
          }
        >
          <span className="text-[11px] font-semibold tracking-tight text-foreground">BQ</span>
          {state === "thinking" && (
            <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-amber-400" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleMic}
          aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
          className="absolute -left-2 -top-1 grid size-6 place-items-center rounded-full border border-border/60 bg-background/90 text-muted-foreground backdrop-blur-md"
        >
          {micOn ? <Mic className="size-3" /> : <MicOff className="size-3 text-destructive" />}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close floating assistant"
          className="absolute -right-2 -top-1 grid size-6 place-items-center rounded-full border border-border/60 bg-background/90 text-muted-foreground backdrop-blur-md"
        >
          <X className="size-3" />
        </button>
      </div>
    </div>
  );
}
