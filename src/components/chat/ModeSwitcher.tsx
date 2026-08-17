import { cn } from "@/lib/utils";
import { AI_MODES, type AiMode } from "@/lib/modes";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useEffect, useRef } from "react";

interface ModeSwitcherProps {
  activeMode: AiMode;
  onModeChange: (mode: AiMode) => void;
  className?: string;
}

export function ModeSwitcher({ activeMode, onModeChange, className }: ModeSwitcherProps) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [activeMode]);

  return (
    <div className={cn("w-full bg-black/40 border-b border-white/5", className)}>
      <ScrollArea className="w-full whitespace-nowrap">
        <div className="flex w-max items-center gap-1 p-2 px-4">
          {AI_MODES.map((mode) => {
            const Icon = mode.icon;
            const isActive = activeMode === mode.id;
            
            return (
              <button
                key={mode.id}
                ref={isActive ? activeRef : null}
                onClick={() => onModeChange(mode.id)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200",
                  "hover:bg-white/5 active:scale-95",
                  isActive 
                    ? "bg-white/10 text-white shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10" 
                    : "text-muted-foreground hover:text-silver"
                )}
              >
                <Icon className={cn("size-4", isActive ? "text-neon" : "text-current")} />
                {mode.label}
                {isActive && (
                  <span className="ml-1 size-1.5 rounded-full bg-neon animate-pulse" />
                )}
              </button>
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" className="h-1 opacity-0 group-hover:opacity-100" />
      </ScrollArea>
    </div>
  );
}
