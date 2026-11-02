/**
 * Transparent-logo loaders for chat, team chat, and organization AI.
 * No background box; respects prefers-reduced-motion.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

const LOGO_SRC = "/bq-logo-transparent.png";

type LoaderProps = {
  size?: number;
  className?: string;
  label?: string;
};

export function BqLoader({ size = 28, className = "", label }: LoaderProps) {
  return (
    <div
      className={`inline-flex items-center gap-2 ${className}`}
      role="status"
      aria-live="polite"
      aria-label={label ?? "Loading"}
    >
      <img
        src={LOGO_SRC}
        alt=""
        width={size}
        height={size}
        className="bq-spin"
        style={{ background: "transparent" }}
        draggable={false}
      />
      {label ? <span className="text-xs text-muted-foreground">{label}</span> : null}
      <style>{`
        @keyframes bq-spin {
          to { transform: rotate(360deg); }
        }
        .bq-spin {
          animation: bq-spin 0.85s linear infinite;
          background: transparent !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .bq-spin { animation: none; opacity: 0.85; }
        }
      `}</style>
    </div>
  );
}

type StreamProps = {
  text: string;
  streaming?: boolean;
  phase?: string;
  className?: string;
  children?: ReactNode;
};

/**
 * While thinking: rotating logo + phase phrase.
 * When text arrives: logo sits at the end of the streamed words.
 * On finish: logo fades; caller shows action bar.
 */
export function BqStreamText({ text, streaming = false, phase, className = "", children }: StreamProps) {
  const [showLogo, setShowLogo] = useState(true);

  useEffect(() => {
    if (streaming) {
      setShowLogo(true);
      return;
    }
    if (!text) return;
    const t = window.setTimeout(() => setShowLogo(false), 400);
    return () => window.clearTimeout(t);
  }, [streaming, text]);

  if (streaming && !text && !children) {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <BqLoader size={22} />
        <span className="text-sm text-muted-foreground">
          {phase || "Understanding your request"}
        </span>
      </div>
    );
  }

  const logoStyle: CSSProperties = {
    display: "inline-block",
    verticalAlign: "middle",
    marginLeft: 4,
    opacity: showLogo ? 1 : 0,
    transition: "opacity 0.35s ease",
    background: "transparent",
  };

  return (
    <div className={className}>
      <span className="whitespace-pre-wrap text-sm leading-relaxed">
        {children ?? text}
        {streaming && (
          <img
            src={LOGO_SRC}
            alt=""
            width={16}
            height={16}
            className="bq-spin"
            style={logoStyle}
            draggable={false}
          />
        )}
      </span>
      <style>{`
        @keyframes bq-spin {
          to { transform: rotate(360deg); }
        }
        .bq-spin {
          animation: bq-spin 0.85s linear infinite;
          background: transparent !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .bq-spin { animation: none; }
        }
      `}</style>
    </div>
  );
}
