import { useState } from "react";
import { Camera, RefreshCw, X, User, UserCheck, Settings, Mic, MicOff, SendHorizontal } from "lucide-react";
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
}: LiveCameraViewProps) {
  const [draft, setDraft] = useState("");

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSendText(text);
    setDraft("");
  };

  return (
    <div className="absolute inset-0 overflow-hidden bg-black flex flex-col items-center justify-center">
      {/* REAL camera — full screen, primary visual */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn(
          "absolute inset-0 h-[100dvh] w-full object-cover transition-opacity duration-500 pointer-events-none",
          active ? "opacity-100" : "opacity-0",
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
      <div className="absolute inset-x-0 top-0 z-30 flex items-center gap-3 bg-gradient-to-b from-black/80 to-transparent p-4 pt-[env(safe-area-inset-top,1rem)]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h2 className="truncate text-base font-bold tracking-tight text-white sm:text-xl">AI Live Camera</h2>
          <span className={cn("size-2 shrink-0 rounded-full", active ? "bg-emerald-400 animate-pulse" : "bg-white/25")} />
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Live Camera settings"
          className="shrink-0 gap-2 rounded-full bg-white/10 text-white backdrop-blur-md hover:bg-white/20"
          onClick={onOpenSettings}
        >
          <Settings className="size-4" />
          <span className="hidden sm:inline">Settings</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="End session"
          onClick={onEnd}
          className="shrink-0 rounded-full bg-white/10 text-white backdrop-blur-md hover:bg-white/20"
        >
          <X className="size-5" />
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
            className="size-11 rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-md hover:bg-black/60"
          >
            <RefreshCw className="size-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
            onClick={onToggleMic}
            className="size-11 rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-md hover:bg-black/60"
          >
            {micOn ? <Mic className="size-5" /> : <MicOff className="size-5 text-red-400" />}
          </Button>
        </div>
      )}

      {/* Bottom: character selector + text input */}
      <div className="absolute inset-x-0 bottom-0 z-30 space-y-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:p-4 sm:pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
        <div className="mx-auto flex max-w-2xl items-center gap-1 rounded-2xl border border-white/10 bg-black/40 p-1 backdrop-blur-xl">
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
                "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition-all",
                presenterMode === mode.id ? "bg-white text-black" : "text-white/60 hover:bg-white/5 hover:text-white",
              )}
            >
              <mode.icon className="size-4 shrink-0" />
              <span className="truncate">{mode.label}</span>
            </button>
          ))}
        </div>

        <form
          className="mx-auto flex max-w-2xl items-center gap-2 rounded-full border border-white/10 bg-black/50 px-3 py-1.5 backdrop-blur-xl"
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
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white placeholder:text-white/40 focus:outline-none"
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
            className="size-9 shrink-0 rounded-full bg-white text-black hover:bg-white/90 disabled:opacity-40"
          >
            <SendHorizontal className="size-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
