import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface VoiceVisualizerProps {
  level: number;
  active: boolean;
  className?: string;
}

export function VoiceVisualizer({ level, active, className }: VoiceVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>(null);
  const levelRef = useRef(level);
  const offsetRef = useRef(0);

  // Update level ref for the animation loop
  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    if (!active) {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;
      const dpr = window.devicePixelRatio || 1;

      ctx.clearRect(0, 0, width, height);
      
      // Speed of horizontal movement
      offsetRef.current -= 2; 
      if (offsetRef.current < -width) offsetRef.current = 0;

      const centerY = height / 2;
      const amplitude = Math.max(2, levelRef.current * (height / 2.5));
      
      ctx.beginPath();
      ctx.strokeStyle = "#00FF99"; // Neon green matching the theme
      ctx.lineWidth = 2 * dpr;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Draw wave moving from right to left (simulated by offset)
      for (let x = 0; x <= width; x += 2) {
        // Create a wave pattern that feels "live"
        const angle = (x + offsetRef.current) * 0.05;
        const y = centerY + Math.sin(angle) * amplitude * Math.sin(angle * 0.3);
        
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      
      ctx.stroke();

      // Add a subtle glow effect
      ctx.shadowBlur = 10 * dpr;
      ctx.shadowColor = "rgba(0, 255, 153, 0.5)";
      
      animationRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [active]);

  return (
    <div className={cn("relative w-full overflow-hidden h-12 flex items-center", className)}>
      <canvas
        ref={canvasRef}
        width={400}
        height={48}
        className="w-full h-full opacity-80"
      />
    </div>
  );
}
