import { useLive } from "@/lib/live/live-context";
import { 
  Mic, 
  MicOff, 
  Camera, 
  CameraOff, 
  Video, 
  VideoOff, 
  X, 
  Settings, 
  Monitor,
  Wifi,
  WifiOff,
  Maximize2,
  Minimize2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import { LogoMark } from "@/components/Logo";

export function LiveWindow({ onClose }: { onClose: () => void }) {
  const { 
    status, 
    isMuted, 
    isCameraOn, 
    isScreenSharing, 
    level, 
    toggleMute, 
    toggleCamera, 
    toggleScreenShare,
    endLive,
    transcript
  } = useLive();
  
  const [showTranscript, setShowTranscript] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript]);

  const handleClose = () => {
    endLive();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white animate-in fade-in duration-300">
      {/* Header */}
      <header className="flex items-center justify-between p-4 bg-zinc-900/50 backdrop-blur-md border-b border-white/10">
        <div className="flex items-center gap-3">
          <LogoMark size="sm" />
          <span className="font-semibold text-lg tracking-tight">BQ Sqwad AI <span className="text-neon">Live</span></span>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs">
            {status === "connected" || status === "listening" || status === "speaking" || status === "thinking" ? (
              <><Wifi className="size-3 text-neon" /> <span className="text-silver">Connected</span></>
            ) : status === "connecting" || status === "reconnecting" ? (
              <><Wifi className="size-3 text-yellow-500 animate-pulse" /> <span className="text-silver">Reconnecting...</span></>
            ) : (
              <><WifiOff className="size-3 text-red-500" /> <span className="text-silver">Disconnected</span></>
            )}
          </div>
          
          <Button variant="ghost" size="icon" onClick={() => setShowTranscript(!showTranscript)} className="text-silver hover:text-white">
            <Maximize2 className="size-5" />
          </Button>
          
          <Button variant="ghost" size="icon" onClick={handleClose} className="text-silver hover:text-red-500">
            <X className="size-6" />
          </Button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 relative flex flex-col items-center justify-center overflow-hidden p-6">
        {/* Animated Visualizer Overlay */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
          <div className={cn(
            "size-64 rounded-full bg-neon blur-[80px] transition-transform duration-200",
            status === "speaking" ? "scale-125 opacity-40" : status === "thinking" ? "animate-pulse opacity-30" : "scale-100"
          )} />
        </div>

        {/* Status Text */}
        <div className="mb-12 text-center animate-pulse">
          <h2 className="text-2xl font-light text-silver">
            {status === "listening" && "Listening..."}
            {status === "thinking" && "Thinking..."}
            {status === "speaking" && "Speaking..."}
            {status === "connected" && "Ready to talk"}
          </h2>
        </div>

        {/* Central Visualizer / Avatar */}
        <div className="relative size-48 md:size-64 flex items-center justify-center mb-12">
          {/* Outer ring for audio level */}
          <div 
            className="absolute inset-0 rounded-full border-2 border-neon/30 transition-transform duration-75"
            style={{ transform: `scale(${1 + level * 0.4})` }}
          />
          <div 
            className="absolute inset-2 rounded-full border border-neon/20 transition-transform duration-100"
            style={{ transform: `scale(${1 + level * 0.2})` }}
          />
          
          {/* Main Core */}
          <div className={cn(
            "size-32 md:size-40 rounded-full bg-gradient-to-br from-neon/80 to-blue-600 flex items-center justify-center shadow-[0_0_50px_rgba(0,255,255,0.3)] z-10",
            status === "thinking" && "animate-spin duration-[3s]"
          )}>
             <LogoMark size="md" className="text-white" />
          </div>
        </div>

        {/* Transcript Overlay (Bottom) */}
        {showTranscript && (
          <div className="absolute bottom-32 left-1/2 -translate-x-1/2 w-full max-w-2xl px-6 max-h-48 overflow-y-auto" ref={scrollRef}>
            <div className="space-y-4">
              {transcript.slice(-5).map((t: { role: string; text: string }, i: number) => (
                <div key={i} className={cn(
                  "text-sm p-3 rounded-lg backdrop-blur-md border",
                  t.role === "user" ? "bg-white/5 border-white/10 ml-12 text-silver text-right" : "bg-neon/10 border-neon/20 mr-12 text-white text-left"
                )}>
                  {t.text}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Footer Controls */}
      <footer className="p-8 bg-zinc-900/80 backdrop-blur-xl border-t border-white/10">
        <div className="max-w-md mx-auto flex items-center justify-between gap-4">
          <Button 
            variant="outline" 
            size="xl" 
            onClick={toggleMute}
            className={cn(
              "rounded-full size-16 p-0 border-white/10",
              isMuted ? "bg-red-500/10 text-red-500 border-red-500/20" : "bg-white/5 text-silver hover:text-white"
            )}
          >
            {isMuted ? <MicOff className="size-6" /> : <Mic className="size-6" />}
          </Button>

          <Button 
            variant="outline" 
            size="xl" 
            onClick={toggleCamera}
            className={cn(
              "rounded-full size-16 p-0 border-white/10",
              isCameraOn ? "bg-neon/10 text-neon border-neon/20" : "bg-white/5 text-silver hover:text-white"
            )}
          >
            {isCameraOn ? <Camera className="size-6" /> : <CameraOff className="size-6" />}
          </Button>

          <Button 
            variant="hero" 
            size="xl" 
            onClick={handleClose}
            className="rounded-full px-8 h-16 bg-red-600 hover:bg-red-700 text-white font-bold tracking-wide"
          >
            End Session
          </Button>

          <Button 
            variant="outline" 
            size="xl" 
            onClick={toggleScreenShare}
            className={cn(
              "rounded-full size-16 p-0 border-white/10",
              isScreenSharing ? "bg-neon/10 text-neon border-neon/20" : "bg-white/5 text-silver hover:text-white"
            )}
          >
            {isScreenSharing ? <Monitor className="size-6" /> : <Monitor className="size-6" />}
          </Button>

          <Button 
            variant="outline" 
            size="xl" 
            className="rounded-full size-16 p-0 bg-white/5 text-silver hover:text-white border-white/10"
          >
            <Settings className="size-6" />
          </Button>
        </div>
      </footer>
    </div>
  );
}
