import { useEffect, useRef } from "react";
import { Bot } from "lucide-react";
import robotMale from "@/assets/live-robot-male.png";
import robotFemale from "@/assets/live-robot-female.png";
import charEP from "@/assets/character-ep.png";
import charZiking from "@/assets/character-ziking.png";
import charStar from "@/assets/character-star.png";
import charGoodshina from "@/assets/character-goodshina.png";
import charElla from "@/assets/character-ella.png";

export type PresenterMode = "camera" | "female" | "male" | "robot" | "custom" | "ep" | "ziking" | "star" | "goodshina" | "ella";

/**
 * Client-side animated avatar overlay used when a "Presenter" mode other than
 * "Real Camera" is selected. This is a purely cosmetic, on-device visual: a
 * circular avatar (emoji/icon/uploaded photo) that pulses and scales with the
 * live TTS playback amplitude to approximate lip-sync. It does NOT generate a
 * video, does NOT run any face-swap/deepfake model, and nothing here is sent
 * to or rendered by a server — it is CSS/canvas animation only.
 */
export function PresenterAvatar({
  mode,
  getLevel,
  active,
  customImageUrl,
}: {
  mode: PresenterMode;
  getLevel: () => number;
  active: boolean;
  customImageUrl?: string | null;
}) {
  const mouthRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const tick = () => {
      const level = active ? Math.min(1, Math.max(0, getLevel())) : 0;
      if (mouthRef.current) {
        const h = 4 + level * 22;
        mouthRef.current.style.height = `${h}px`;
        mouthRef.current.style.borderRadius = level > 0.15 ? "10px" : "999px";
      }
      if (ringRef.current) {
        const scale = 1 + level * 0.12;
        ringRef.current.style.transform = `scale(${scale})`;
        ringRef.current.style.boxShadow = `0 0 ${20 + level * 60}px hsl(var(--neon) / ${0.15 + level * 0.35})`;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [active, getLevel]);

  const bg =
    mode === "female" || mode === "ella" || mode === "star" || mode === "goodshina"
      ? "bg-[radial-gradient(circle_at_50%_35%,hsl(320_80%_60%/0.35),transparent_65%)]"
      : mode === "male" || mode === "ziking" || mode === "ep"
        ? "bg-[radial-gradient(circle_at_50%_35%,hsl(210_80%_55%/0.35),transparent_65%)]"
        : mode === "robot"
          ? "bg-[radial-gradient(circle_at_50%_35%,hsl(160_84%_50%/0.35),transparent_65%)]"
          : "bg-[radial-gradient(circle_at_50%_35%,hsl(var(--neon)/0.3),transparent_65%)]";

  const getRobotSrc = () => {
    switch (mode) {
      case "female": return robotFemale;
      case "male": return robotMale;
      case "ep": return charEP;
      case "ziking": return charZiking;
      case "star": return charStar;
      case "goodshina": return charGoodshina;
      case "ella": return charElla;
      default: return null;
    }
  };

  const robotSrc = getRobotSrc();

  return (
    <div className={`absolute inset-0 grid place-items-center ${bg}`} aria-hidden="true">
      <div
        ref={ringRef}
        className="relative flex size-full max-h-full max-w-full items-center justify-center overflow-hidden rounded-[inherit] transition-transform duration-75"
      >
        {mode === "custom" && customImageUrl ? (
          <img
            src={customImageUrl}
            alt="Custom presenter avatar"
            className="size-full object-cover"
          />
        ) : robotSrc ? (
          <img
            src={robotSrc}
            alt={mode === "female" ? "Female AI robot character" : "Male AI robot character"}
            loading="lazy"
            width={816}
            height={816}
            className="size-full object-contain drop-shadow-[0_0_25px_rgba(255,255,255,0.25)]"
          />
        ) : (
          <Bot className="size-16 text-neon sm:size-24" />
        )}
        {/* "mouth" bar that grows with TTS amplitude — a simple lip-sync cue,
            not a real viseme/phoneme animation. */}
        <div
          ref={mouthRef}
          className="absolute bottom-3 h-1 w-8 rounded-full bg-foreground/70 transition-[height,border-radius] duration-75"
        />
      </div>
    </div>
  );
}
