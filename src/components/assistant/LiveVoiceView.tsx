import { Mic, MicOff, Volume2, VolumeX, X, Settings, MonitorUp, MonitorX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoiceVisualizer } from "./VoiceVisualizer";
import { cn } from "@/lib/utils";

interface LiveVoiceViewProps {
  state: "idle" | "listening" | "processing" | "speaking";
  level: number;
  micOn: boolean;
  voiceOn: boolean;
  active: boolean;
  onToggleMic: () => void;
  onToggleVoice: () => void;
  onEnd: () => void;
  onStart: () => void;
  onOpenSettings?: () => void;
  onToggleScreen?: () => void;
  screenActive?: boolean;
  smartMode?: boolean;
}

export function LiveVoiceView({
  state,
  level,
  micOn,
  voiceOn,
  active,
  onToggleMic,
  onToggleVoice,
  onEnd,
  onStart,
  onOpenSettings,
  onToggleScreen,
  screenActive,
  smartMode = false,
}: LiveVoiceViewProps) {
  return (
    <div className="relative flex flex-1 flex-col items-center justify-between p-6 overflow-hidden">
      {/* Top Section: Title & Status */}
      <div className="flex w-full items-center justify-between z-10">
        <div className="flex flex-col">
          <h2 className="text-3xl font-black text-white tracking-tight leading-none uppercase">BQ Sqwad AI Voice</h2>
          <div className="flex items-center gap-2.5 mt-2">
            <span className={cn(
              "size-3 rounded-full",
              active ? (state === "listening" || state === "speaking" ? "bg-emerald-400 animate-pulse shadow-[0_0_12px_rgba(52,211,153,0.5)]" : "bg-emerald-400") : "bg-white/20"
            )} />
            <span className="text-sm font-black text-white uppercase tracking-[0.2em]">
              {active ? state : "Disconnected"}
            </span>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={onOpenSettings}
            className="size-12 rounded-full bg-white/10 text-white hover:bg-white/20 transition-all active:scale-90"
          >
            <Settings className="size-6" />
          </Button>
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={onEnd}
            className="size-12 rounded-full bg-red-500/20 text-red-500 hover:bg-red-500/30 hover:text-red-400 transition-all active:scale-90"
          >
            <X className="size-6" />
          </Button>
        </div>
      </div>

      {/* Center Section: Visualizer */}
      <div className="relative flex flex-1 items-center justify-center w-full">
        <VoiceVisualizer 
          state={active ? state : "idle"} 
          level={level}
          className="scale-110 sm:scale-125"
        />
        
        {!active && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/20 backdrop-blur-sm rounded-3xl z-20">
            <Button 
              size="lg" 
              onClick={onStart}
              className="rounded-full px-8 py-6 text-lg font-bold bg-white text-black hover:bg-white/90 shadow-[0_0_30px_rgba(255,255,255,0.3)] transition-all active:scale-95"
            >
              Start Conversation
            </Button>
            <p className="mt-4 text-sm text-white/40">Speak naturally with your AI assistant</p>
          </div>
        )}
      </div>

      {/* Bottom Section: Controls */}
      <div className="w-full max-w-md z-10">
        <div className="flex items-center justify-center gap-3 bg-white/5 backdrop-blur-xl rounded-full p-2 border border-white/10">
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleScreen}
            className={cn(
              "size-14 rounded-full transition-all duration-300",
              screenActive ? "bg-primary/20 text-primary border border-primary/30" : "bg-white/5 text-white/40"
            )}
            title={screenActive ? "Stop sharing screen" : smartMode ? "Smart Share Screen · text-only answers" : "Share screen"}
            aria-label={screenActive ? "Stop sharing screen" : smartMode ? "Start Smart Share Screen" : "Share screen"}
          >
            <div className="relative">
              {screenActive ? <MonitorX className="size-6" /> : <MonitorUp className="size-6" />}
              {screenActive && <span className="absolute -top-1 -right-1 size-3 bg-primary rounded-full animate-pulse" />}
            </div>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleMic}
            className={cn(
              "size-14 rounded-full transition-all duration-300",
              micOn ? "bg-white/10 text-white" : "bg-red-500/20 text-red-500 hover:bg-red-500/30"
            )}
          >
            {micOn ? <Mic className="size-6" /> : <MicOff className="size-6" />}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleVoice}
            className={cn(
              "size-14 rounded-full transition-all duration-300",
              voiceOn ? "bg-white/10 text-white" : "bg-white/5 text-white/40"
            )}
          >
            {voiceOn ? <Volume2 className="size-6" /> : <VolumeX className="size-6" />}
          </Button>

          <Button
            variant="ghost"
            size="lg"
            onClick={onEnd}
            className="h-14 rounded-full px-8 bg-red-500 text-white hover:bg-red-600 font-bold transition-all active:scale-95"
          >
            End Session
          </Button>
        </div>
      </div>
    </div>
  );
}
