import { useState } from "react";
import { Camera, RefreshCw, X, User, UserCheck, Settings, Mic, MicOff, SendHorizontal, Zap, ZapOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PresenterAvatar, type PresenterMode } from "@/components/camera/PresenterAvatar";

interface LiveCameraViewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  starting: boolean;
  facing: "user" | "environment";
  presenterMode: PresenterMode;
  customAvatarUrl: string | null;
  onStart: (facing: "user" | "environment") => void;
  onEnd: () => void;
  onFlip: () => void;
  onPresenterChange: (mode: PresenterMode) => void;
  getLevel: () => number;
  onOpenSettings: () => void;
  onSendText: (text: string) => void;
  micOn: boolean;
  onToggleMic: () => void;
  torchSupported?: boolean;
  torchOn?: boolean;
  onToggleTorch?: () => void;
}


export function LiveCameraView({
  videoRef,
  active,
  starting,
  facing,
  presenterMode,
  customAvatarUrl,
  onStart,
  onEnd,
  onFlip,
  onPresenterChange,
  getLevel,
  onOpenSettings,
  onSendText,
  micOn,
  onToggleMic,
  torchSupported,
  torchOn,
  onToggleTorch,
}: LiveCameraViewProps) {

  const [draft, setDraft] = useState("");

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSendText(text);
    setDraft("");
  };

  return (
    <div data-force-dark className="absolute inset-0 overflow-hidden bg-black flex flex-col items-center justify-center">
      {/* REAL camera — full screen, primary visual */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn(
          "absolute inset-0 h-[100dvh] w-full object-cover transition-opacity duration-300 pointer-events-none",
          active || starting ? "opacity-100" : "opacity-0",
        )}
        style={{ transform: facing === "user" ? "scaleX(-1)" : "none" }}
      />

      {/* Floating AI robot character overlay (never covers the whole camera) */}
      {presenterMode !== "camera" && (
        <div className="pointer-events-none absolute bottom-40 right-3 z-20 size-28 overflow-hidden rounded-2xl border border-white/15 bg-black/40 backdrop-blur-md sm:bottom-44 sm:right-6 sm:size-44">
          <PresenterAvatar
            mode={presenterMode}
            getLevel={getLevel}
            active={active}
            customImageUrl={customAvatarUrl}
          />
        </div>
      )}

      {/* Top bar */}
      <div className="absolute inset-x-0 top-0 z-30 flex items-center gap-3 border-b border-sky-300/10 bg-gradient-to-b from-slate-950/95 via-slate-950/70 to-transparent px-4 pb-7 pt-[calc(env(safe-area-inset-top,1.5rem)+0.65rem)] sm:px-6">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2.5">
            <h2 className="truncate text-lg font-extrabold tracking-tight text-white sm:text-xl">BQ SQWAD AI</h2>
            <span className={cn("size-3 shrink-0 rounded-full", active ? "bg-emerald-400 animate-pulse shadow-[0_0_12px_rgba(52,211,153,0.5)]" : "bg-white/25")} />
          </div>
          <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-100/75">Live Camera Workspace · {active ? "AI session active" : starting ? "Connecting" : "Ready to start"}</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Live Camera settings"
          className="size-11 shrink-0 rounded-xl border border-sky-200/20 bg-slate-900/65 text-sky-50 backdrop-blur-md hover:bg-sky-500/20 active:scale-95 transition-all"
          onClick={onOpenSettings}
        >
          <Settings className="size-6" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="End session"
          onClick={onEnd}
          className="size-11 shrink-0 rounded-xl border border-white/15 bg-slate-900/65 text-white/85 backdrop-blur-md hover:border-sky-200/40 hover:bg-sky-500/20 hover:text-white active:scale-95 transition-all"
        >
          <X className="size-6" />
        </Button>
      </div>

      {/* Start / loading overlays */}
      {!active && !starting && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/70 backdrop-blur-sm">
          <Button
            size="lg"
            onClick={() => onStart(facing)}
            className="rounded-full bg-white px-10 py-6 text-lg font-bold text-black shadow-[0_0_30px_rgba(255,255,255,0.25)] transition-all hover:bg-white/90 active:scale-95"
          >
            Start Camera
          </Button>
          <p className="text-sm text-white/60">Camera + voice + text, all in one session</p>
        </div>
      )}
      {starting && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/50 backdrop-blur-md">
          <div className="size-12 animate-spin rounded-full border-4 border-white/20 border-t-white" />
          <p className="font-medium text-white">Initializing camera...</p>
        </div>
      )}

      {/* Camera side controls */}
      {active && (
        <div className="absolute right-3 top-20 z-30 flex flex-col gap-3 sm:right-6">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Flip camera"
            onClick={onFlip}
            className="size-11 rounded-xl border border-sky-200/15 bg-slate-950/65 text-sky-50 backdrop-blur-md hover:border-sky-200/40 hover:bg-sky-500/20 active:scale-95 transition-all"
          >
            <RefreshCw className="size-5" />
          </Button>
          
          {torchSupported && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={torchOn ? "Turn off torch" : "Turn on torch"}
              onClick={onToggleTorch}
              className={cn(
                "size-11 rounded-xl border border-sky-200/15 backdrop-blur-md active:scale-95 transition-all",
                torchOn ? "bg-amber-400 text-black border-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.5)]" : "bg-slate-950/65 text-sky-50 hover:bg-sky-500/20"
              )}
            >
              {torchOn ? <Zap className="size-5" /> : <ZapOff className="size-5" />}
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
            onClick={onToggleMic}
            className="size-11 rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-md hover:bg-black/60 active:scale-90 transition-all"
          >
            {micOn ? <Mic className="size-5" /> : <MicOff className="size-5 text-red-400" />}
          </Button>
        </div>
      )}


      {/* Bottom: character selector + text input */}
      <div className="absolute inset-x-0 bottom-0 z-30 space-y-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:p-4 sm:pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
        <div className="mx-auto flex max-w-2xl items-center gap-1 overflow-x-auto rounded-2xl border border-sky-200/15 bg-slate-950/75 p-1.5 shadow-2xl shadow-black/30 backdrop-blur-xl">
          {[
            { id: "camera", label: "Camera", icon: Camera },
            { id: "ep", label: "EP", icon: User },
            { id: "ziking", label: "Ziking", icon: User },
            { id: "star", label: "Star", icon: UserCheck },
            { id: "goodshina", label: "Goodshina", icon: UserCheck },
            { id: "ella", label: "Ella", icon: UserCheck },
            { id: "male", label: "Male AI", icon: User },
            { id: "female", label: "Female AI", icon: UserCheck },
          ].map((mode) => (
            <button
              key={mode.id}
              onClick={() => onPresenterChange(mode.id as PresenterMode)}
              className={cn(
                "flex min-w-[68px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all",
                presenterMode === mode.id ? "bg-sky-300 text-slate-950 shadow-lg shadow-sky-500/20" : "text-white/65 hover:bg-sky-400/10 hover:text-white",
              )}
            >
              <mode.icon className="size-4 shrink-0" />
              <span className="truncate">{mode.label}</span>
            </button>
          ))}
        </div>

        <form
          className="mx-auto flex max-w-2xl items-center gap-2 rounded-2xl border border-sky-200/20 bg-slate-950/80 px-3 py-2 shadow-2xl shadow-black/30 backdrop-blur-xl"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask about what the camera sees..."
            aria-label="Ask about what the camera sees"
            className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-white placeholder:text-sky-100/45 focus:outline-none"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
            onClick={onToggleMic}
            className="size-9 shrink-0 rounded-full text-white hover:bg-white/10"
          >
            {micOn ? <Mic className="size-4" /> : <MicOff className="size-4 text-red-400" />}
          </Button>
          <Button
            type="submit"
            size="icon"
            disabled={!draft.trim()}
            aria-label="Send question"
            className="size-9 shrink-0 rounded-xl bg-sky-300 text-slate-950 hover:bg-sky-200 disabled:opacity-40"
          >
            <SendHorizontal className="size-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
