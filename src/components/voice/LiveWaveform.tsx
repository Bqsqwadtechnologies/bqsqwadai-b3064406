import { useEffect, useRef } from "react";

/**
 * Live waveform driven by a real-time amplitude source (mic or TTS playback).
 * Reads the level via a getter (not React state) so it can redraw at high
 * frame rate without re-rendering the parent tree.
 */
export function LiveWaveform({
  getLevel,
  active,
  className = "",
  barCount = 28,
}: {
  getLevel: () => number;
  active: boolean;
  className?: string;
  barCount?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const historyRef = useRef<number[]>(Array(barCount).fill(0));
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const neon = `hsl(${styles.getPropertyValue("--neon").trim() || "160 84% 50%"})`;
    const muted = `hsl(${styles.getPropertyValue("--muted-foreground").trim() || "215 15% 60%"} / 0.35)`;

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth || 280;
      const height = canvas.clientHeight || 64;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const level = active ? Math.min(1, Math.max(0, getLevel())) : 0;
      const history = historyRef.current;
      history.shift();
      history.push(level);

      const gap = 3;
      const barWidth = Math.max(2, width / barCount - gap);
      history.forEach((v, i) => {
        const h = Math.max(3, v * (height - 8) + 3);
        const x = i * (barWidth + gap);
        const y = (height - h) / 2;
        ctx.fillStyle = active ? neon : muted;
        ctx.beginPath();
        const r = Math.min(barWidth / 2, 4);
        ctx.roundRect ? ctx.roundRect(x, y, barWidth, h, r) : ctx.rect(x, y, barWidth, h);
        ctx.fill();
      });

      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [active, getLevel, barCount]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
