import { useRef, useState } from "react";
import { Maximize2, Minimize2, Move, X } from "lucide-react";

type Props = {
  transcript: string;
  answer: string;
  onClose: () => void;
};

export function SmartPracticePanel({ transcript, answer, onClose }: Props) {
  const viewportWidth = typeof window === "undefined" ? 1024 : window.innerWidth;
  const viewportHeight = typeof window === "undefined" ? 768 : window.innerHeight;
  const [position, setPosition] = useState({ x: 16, y: 88 });
  const [size, setSize] = useState({ width: 360, height: 300 });
  const [minimized, setMinimized] = useState(false);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null);
  const resizeRef = useRef<{ pointerId: number; x: number; y: number; width: number; height: number } | null>(null);

  return (
    <section
      aria-label="BQ Sqwad AI Smart Practice panel"
      className="fixed z-[100] flex flex-col overflow-hidden rounded-2xl border border-sky-300/60 bg-slate-950/95 text-left text-white shadow-2xl backdrop-blur-xl"
      style={{
        left: Math.max(8, Math.min(position.x, Math.max(8, viewportWidth - Math.min(size.width, viewportWidth - 16) - 8))),
        top: Math.max(8, Math.min(position.y, Math.max(8, viewportHeight - (minimized ? 54 : size.height) - 8))),
        width: "min(" + size.width + "px, calc(100vw - 16px))",
        height: minimized ? 52 : "min(" + size.height + "px, calc(100vh - 16px))",
        touchAction: "none",
      }}
    >
      <header
        className="flex min-h-[50px] shrink-0 cursor-move items-center gap-2 border-b border-white/10 bg-slate-900 px-3"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: position.x, top: position.y };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          setPosition({
            x: Math.max(8, Math.min(window.innerWidth - 240, drag.left + event.clientX - drag.x)),
            y: Math.max(8, Math.min(window.innerHeight - 52, drag.top + event.clientY - drag.y)),
          });
        }}
        onPointerUp={(event) => { if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null; }}
        onPointerCancel={() => { dragRef.current = null; }}
      >
        <Move className="size-4 shrink-0 text-sky-300" />
        <span className="min-w-0 flex-1 truncate text-xs font-bold uppercase tracking-wider text-sky-200">BQ Sqwad AI · Smart Practice</span>
        <span className="hidden rounded-full bg-sky-400/15 px-2 py-1 text-[10px] text-sky-200 sm:inline">Text-only</span>
        <button type="button" aria-label={minimized ? "Expand Smart Practice panel" : "Minimize Smart Practice panel"} className="rounded-md p-1.5 hover:bg-white/10" onClick={() => setMinimized((value) => !value)}>
          {minimized ? <Maximize2 className="size-4" /> : <Minimize2 className="size-4" />}
        </button>
        <button type="button" aria-label="Close Smart Practice panel" className="rounded-md p-1.5 hover:bg-white/10" onClick={onClose}>
          <X className="size-4" />
        </button>
      </header>
      {!minimized && (
        <div className="relative flex min-h-0 flex-1 flex-col gap-2 p-3">
          <div className="shrink-0">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-white/50">Heard question</p>
            <p className="max-h-20 overflow-y-auto text-sm text-white/85">{transcript || "Listening for the next question…"}</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/10 bg-black/35 p-3">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-sky-200">Suggested answer</p>
            <div className="whitespace-pre-wrap break-words text-sm font-medium leading-relaxed">{answer || "Your answer will appear here as text."}</div>
          </div>
          <div
            role="separator"
            aria-label="Resize Smart Practice panel"
            title="Drag to resize"
            className="absolute bottom-1 right-1 h-5 w-5 cursor-nwse-resize rounded-br-md border-b-2 border-r-2 border-sky-300/80"
            onPointerDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.setPointerCapture(event.pointerId);
              resizeRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, width: size.width, height: size.height };
            }}
            onPointerMove={(event) => {
              const resize = resizeRef.current;
              if (!resize || resize.pointerId !== event.pointerId) return;
              setSize({
                width: Math.max(260, Math.min(Math.min(600, window.innerWidth - 16), resize.width + event.clientX - resize.x)),
                height: Math.max(190, Math.min(Math.min(650, window.innerHeight - 16), resize.height + event.clientY - resize.y)),
              });
            }}
            onPointerUp={(event) => { if (resizeRef.current?.pointerId === event.pointerId) resizeRef.current = null; }}
            onPointerCancel={() => { resizeRef.current = null; }}
          />
        </div>
      )}
    </section>
  );
}
