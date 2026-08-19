import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface VoiceVisualizerProps {
  level: number;
  active: boolean;
  className?: string;
}

export function VoiceVisualizer({ level, active, className }: VoiceVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number>(null);
  const levelRef = useRef(level);
  
  // Use 15 bars for a clean modern look
  const barCount = 15;
  const barsRef = useRef<HTMLDivElement[]>([]);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    if (!active) {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      // Reset bar heights
      barsRef.current.forEach(bar => {
        if (bar) bar.style.height = '4px';
      });
      return;
    }

    const render = () => {
      // Smooth out the level changes
      const currentLevel = levelRef.current;
      
      barsRef.current.forEach((bar, i) => {
        if (!bar) return;
        
        // Create some variation between bars for a more natural feel
        // Bars in the middle react more strongly to the audio level
        const centerOffset = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const sensitivity = 1 - centerOffset * 0.5;
        
        // Base height + reactive height based on real audio amplitude
        // Adding a small random jitter for "organic" feel
        const randomJitter = (Math.random() - 0.5) * 0.1;
        const targetHeight = 4 + (currentLevel + randomJitter) * 36 * sensitivity;
        
        // Smooth transition using simple linear interpolation (lerp)
        const currentHeight = parseFloat(bar.style.height || '4');
        const nextHeight = currentHeight + (targetHeight - currentHeight) * 0.3;
        
        bar.style.height = `${Math.max(4, nextHeight)}px`;
      });
      
      animationRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [active]);

  return (
    <div 
      ref={containerRef}
      className={cn("flex items-center justify-center gap-[3px] h-12 w-full", className)}
    >
      {Array.from({ length: barCount }).map((_, i) => (
        <div
          key={i}
          ref={el => { if (el) barsRef.current[i] = el; }}
          className="w-[3px] bg-neon rounded-full transition-all duration-75 ease-out shadow-[0_0_8px_rgba(var(--neon-rgb),0.3)]"
          style={{ height: '4px' }}
        />
      ))}
    </div>
  );
}
