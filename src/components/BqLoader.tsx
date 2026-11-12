import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { TransparentLogo } from "@/components/TransparentLogo";

type LoaderProps = { size?: number; className?: string; label?: string };

export function BqLoader({ size = 18, className = "", label }: LoaderProps) {
  return (
    <div className={`inline-flex items-center gap-2 ${className}`} role="status" aria-live="polite" aria-label={label ?? "Loading"}>
      <TransparentLogo width={size} height={size} alt="" className="bq-spin shrink-0" />
      {label ? <span className="text-xs text-muted-foreground">{label}</span> : null}
      <style>{`@keyframes bq-spin { to { transform: rotate(360deg); } }
        .bq-spin { animation: bq-spin 0.85s linear infinite; background: transparent !important; }
        @media (prefers-reduced-motion: reduce) { .bq-spin { animation: none; opacity: 0.85; } }`}</style>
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
  const logoStyle: CSSProperties = { opacity: showLogo ? 1 : 0, transition: "opacity 0.35s ease", background: "transparent" };
  return (
    <div className={className}>
      <div className="flex items-start gap-2">
        {streaming && (
          <span className="mt-1 inline-flex size-4 shrink-0 items-center justify-center" role="status" aria-label="BQ Sqwad AI is replying">
            <TransparentLogo width={16} height={16} alt="" className="bq-spin" style={logoStyle} />
          </span>
        )}
        <div className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed">{children ?? text}</div>
      </div>
      <style>{`@keyframes bq-spin { to { transform: rotate(360deg); } }
        .bq-spin { animation: bq-spin 0.85s linear infinite; background: transparent !important; }
        @media (prefers-reduced-motion: reduce) { .bq-spin { animation: none; } }`}</style>
    </div>
  );
}
