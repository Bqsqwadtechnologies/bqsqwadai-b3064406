import { Camera, CameraOff, RefreshCw, X, User, UserCheck, Settings } from "lucide-react";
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
}: LiveCameraViewProps) {
  return (
    <div className="relative flex flex-1 flex-col items-center justify-between p-6 overflow-hidden">
      {/* Top Section */}
      <div className="flex w-full items-center justify-between z-20 px-2 sm:px-4">
        <div className="flex flex-col">
          <h2 className="text-xl font-bold text-white tracking-tight sm:text-2xl">Live Camera</h2>
          <div className="flex items-center gap-2 mt-1">
            <span className={cn(
              "size-2 rounded-full",
              active ? "bg-emerald-400" : "bg-white/20"
            )} />
            <span className="text-xs font-medium text-white/50 uppercase tracking-widest">
              {active ? "Active" : "Idle"}
            </span>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
           <Button
             variant="ghost"
             size="icon"
             className="rounded-full bg-white/5 text-white/70 hover:bg-white/10"
             onClick={() => {/* Settings logic will be handled in parent */}}
           >
             <Settings className="size-5" />
           </Button>
           <Button 
             variant="ghost" 
             size="icon" 
             onClick={onEnd}
             className="rounded-full bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
           >
             <X className="size-5" />
           </Button>
        </div>
      </div>

      {/* Center View Area - Cinematic Wide Screen */}
      <div className="relative flex-1 w-full max-w-5xl mx-auto my-4 rounded-3xl overflow-hidden bg-black/40 border border-white/10 shadow-2xl z-10 aspect-video sm:aspect-auto">
        {presenterMode === "camera" ? (
          <div className="relative w-full h-full">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={cn(
                "h-full w-full object-cover transition-opacity duration-500",
                active ? "opacity-100" : "opacity-0"
              )}
              style={{ transform: facing === "user" ? "scaleX(-1)" : "none" }}
            />
            {!active && !starting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm z-30">
                <Button 
                  size="lg" 
                  onClick={() => onStart(facing)}
                  className="rounded-full px-8 py-6 text-lg font-bold bg-white text-black hover:bg-white/90 shadow-[0_0_30px_rgba(255,255,255,0.3)] transition-all active:scale-95"
                >
                  Start Camera
                </Button>
                <p className="mt-4 text-sm text-white/60">Choose a view mode below</p>
              </div>
            )}
            {starting && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-md z-30">
                <div className="flex flex-col items-center gap-4">
                  <div className="size-12 border-4 border-white/20 border-t-white rounded-full animate-spin" />
                  <p className="text-white font-medium">Initializing camera...</p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="relative w-full h-full flex items-center justify-center bg-gradient-to-b from-white/5 to-transparent">
             <PresenterAvatar 
                mode={presenterMode} 
                getLevel={getLevel}
                active={active}
                customImageUrl={customAvatarUrl}
             />
          </div>
        )}

        {/* Floating Toolbar (Camera Specific) */}
        {active && presenterMode === "camera" && (
          <div className="absolute bottom-6 right-6 flex flex-col gap-3 z-30">
            <Button
              variant="ghost"
              size="icon"
              onClick={onFlip}
              className="size-12 rounded-full bg-black/40 backdrop-blur-md text-white border border-white/10 hover:bg-black/60"
            >
              <RefreshCw className="size-5" />
            </Button>
          </div>
        )}
      </div>

      {/* Bottom Section: View Selector & Controls */}
      <div className="w-full max-w-2xl z-20 space-y-4">
        {/* Presenter Mode Selector */}
        <div className="flex items-center justify-center gap-2 p-1 bg-white/5 backdrop-blur-xl rounded-2xl border border-white/10">
          {[
            { id: 'camera', label: 'Camera', icon: Camera },
            { id: 'male', label: 'Male AI', icon: User },
            { id: 'female', label: 'Female AI', icon: UserCheck },
          ].map((mode) => (
            <button
              key={mode.id}
              onClick={() => onPresenterChange(mode.id as PresenterMode)}
              className={cn(
                "flex flex-1 items-center justify-center gap-2 px-4 py-3 rounded-xl transition-all duration-300 font-medium text-sm",
                presenterMode === mode.id 
                  ? "bg-white text-black shadow-lg" 
                  : "text-white/60 hover:text-white hover:bg-white/5"
              )}
            >
              <mode.icon className="size-4" />
              {mode.label}
            </button>
          ))}
        </div>

        {/* Session Controls */}
        <div className="flex items-center justify-center gap-4">
          {active ? (
             <Button
                variant="hero"
                size="lg"
                onClick={onEnd}
                className="h-14 rounded-full px-12 bg-red-500 text-white hover:bg-red-600 font-bold shadow-lg transition-all active:scale-95"
              >
                End Session
              </Button>
          ) : presenterMode !== 'camera' && (
            <Button
              variant="hero"
              size="lg"
              onClick={() => onStart(facing)}
              className="h-14 rounded-full px-12 bg-white text-black hover:bg-white/90 font-bold shadow-lg transition-all active:scale-95"
            >
              Activate Avatar
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
