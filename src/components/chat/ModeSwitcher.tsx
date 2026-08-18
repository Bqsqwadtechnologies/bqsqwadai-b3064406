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
    <div className={cn("w-full bg-transparent overflow-hidden", className)}>
      <ScrollArea className="w-full whitespace-nowrap">
        <div className="flex w-max items-center gap-1 py-2 px-2">
          {AI_MODES.map((mode) => {
            const Icon = mode.icon;
            const isActive = activeMode === mode.id;
            
            return (
              <button
                key={mode.id}
                ref={isActive ? activeRef : null}
                onClick={() => onModeChange(mode.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all duration-200",
                  "hover:bg-white/5 active:scale-95 border border-transparent shrink-0",
                  isActive 
                    ? "bg-white/10 text-white border-neon/30 shadow-[0_0_10px_rgba(0,255,170,0.1)]" 
                    : "text-silver/60 hover:text-silver hover:bg-white/5"
                )}
              >
                <Icon className={cn("size-3.5", isActive ? "text-neon" : "text-current")} />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" className="h-1 opacity-0" />
      </ScrollArea>
    </div>
  );
}
