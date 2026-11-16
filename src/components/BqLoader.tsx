import { useEffect, useState, type ReactNode } from "react";
import { TransparentLogo } from "@/components/TransparentLogo";

type LoaderProps = { size?: number; className?: string; label?: string };

export function BqLoader({ size = 18, className = "", label }: LoaderProps) {
  return (
    <div className={`inline-flex items-center gap-2 ${className}`} role="status" aria-live="polite" aria-label={label ?? "Loading"}>
      <span className="inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
        <TransparentLogo width={size} height={size} alt="" />
      </span>
      <span className="bq-loader-dots" aria-hidden="true"><i /><i /><i /></span>
      {label ? <span className="text-xs text-muted-foreground">{label}</span> : null}
      <style>{`
        .bq-loader-dots { display: inline-flex; align-items: center; gap: 3px; }
        .bq-loader-dots i { width: 3px; height: 3px; border-radius: 9999px; background: currentColor; opacity: .35; animation: bq-dot-pulse 1.1s ease-in-out infinite; }
        .bq-loader-dots i:nth-child(2) { animation-delay: .15s; }
        .bq-loader-dots i:nth-child(3) { animation-delay: .3s; }
        @keyframes bq-dot-pulse { 0%, 60%, 100% { opacity: .3; transform: translateY(0); } 30% { opacity: .85; transform: translateY(-2px); } }
        @media (prefers-reduced-motion: reduce) { .bq-loader-dots i { animation: none; opacity: .65; } }
      `}</style>
    </div>
  );
}

type StreamProps = { text: string; streaming?: boolean; phase?: string; className?: string; children?: ReactNode };

export function BqStreamText({ text, streaming = false, phase, className = "", children }: StreamProps) {
  const [showLogo, setShowLogo] = useState(true);
  useEffect(() => {
    if (streaming) { setShowLogo(true); return; }
    if (!text) return;
    const timer = window.setTimeout(() => setShowLogo(false), 400);
    return () => window.clearTimeout(timer);
  }, [streaming, text]);

  if (streaming && !text && !children) {
    return <div className={`flex items-center gap-2 ${className}`}><BqLoader size={18} /><span className="text-sm text-muted-foreground">{phase || "Understanding your request"}</span></div>;
  }
  return (
    <div className={className}>
      <div className="flex items-start gap-2">
        {streaming && (
          <span className="mt-1 inline-flex size-4 shrink-0 items-center justify-center" role="status" aria-label="BQ Sqwad AI is replying"
            style={{ opacity: showLogo ? 1 : 0, transition: "opacity 0.35s ease" }}>
            <TransparentLogo width={16} height={16} alt="" />
          </span>
        )}
        <div className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed">{children ?? text}</div>
      </div>
    </div>
  );
}
