import { useEffect, useRef, useState, type ReactNode } from "react";
import { Volume2, VolumeX, Play, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { LogoMark } from "@/components/Logo";
import { getAuthMedia, type AuthMedia } from "@/lib/alerts.functions";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  variant,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
  variant?: "signin" | "signup";
}) {
  const [media, setMedia] = useState<AuthMedia | null>(null);
  useEffect(() => {
    let alive = true;
    getAuthMedia()
      .then((m) => alive && setMedia(m))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const show =
    !!media?.enabled &&
    !!(media.videoUrl || media.posterUrl) &&
    (variant === "signup" ? media.showOnSignUp : media.showOnSignIn);

  const intro = show && !!media?.videoUrl;

  // Try to play with sound; browsers that block audible autoplay get a muted
  // start plus a clear "Tap for sound" button.
  useEffect(() => {
    const v = videoRef.current;
    if (!intro || !v) return;
    v.muted = false;
    v.play()
      .then(() => setMuted(false))
      .catch(() => {
        v.muted = true;
        setMuted(true);
        void v.play().catch(() => {});
      });
  }, [intro]);

  const toggleSound = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (!v.muted) { void v.play().catch(() => {}); setPaused(false); }
  };

  const [paused, setPaused] = useState(false);
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { void v.play().catch(() => {}); setPaused(false); }
    else { v.pause(); setPaused(true); }
  };

  const overlay = Math.min(90, Math.max(0, Number(media?.overlay ?? 55))) / 100;
  const [mediaFailed, setMediaFailed] = useState(false);
  const visible = show && !mediaFailed;

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-white px-4 py-14 text-slate-900">
      {/* Always-on branded fallback; media layers on top once (and only if) it loads. */}
      <div className="pointer-events-none fixed inset-0 -z-20 bg-[radial-gradient(55%_60%_at_50%_0%,color-mix(in_oklab,var(--primary)_30%,transparent),transparent)]" aria-hidden />
      {visible && media ? (
        <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden>
          {media.videoUrl ? (
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              src={media.videoUrl}
              poster={media.posterUrl || undefined}
              loop
              autoPlay
              muted
              playsInline
              preload="metadata"
              onError={() => setMediaFailed(true)}
            />
          ) : (
            <img src={media.posterUrl} alt="" className="h-full w-full object-cover" onError={() => setMediaFailed(true)} />
          )}
          <div className="absolute inset-0 bg-background" style={{ opacity: overlay }} />
        </div>
      ) : null}
      {intro && !mediaFailed ? (
        <div className="fixed right-4 top-4 z-20 flex gap-2">
          <Button variant="outline" size="sm" onClick={togglePlay} className="gap-2 bg-background/60 backdrop-blur" aria-label={paused ? "Play background video" : "Pause background video"}>
            {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
            {paused ? "Play" : "Pause"}
          </Button>
          <Button variant="outline" size="sm" onClick={toggleSound} className="gap-2 bg-background/60 backdrop-blur" aria-label={muted ? "Turn video sound on" : "Mute video"} aria-pressed={!muted}>
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            {muted ? "Tap for sound" : "Mute"}
          </Button>
        </div>
      ) : null}
      <div className="relative z-10 flex w-full max-w-md flex-col items-center">
        {visible && media?.headline ? (
          <div className="mb-6 text-center [text-shadow:0_1px_6px_rgb(0_0_0/0.8)]">
            <p className="text-2xl font-bold text-foreground">{media.headline}</p>
            {media.subline ? <p className="mt-2 text-sm text-muted-foreground">{media.subline}</p> : null}
          </div>
        ) : null}
        <div
          className={
            visible
              ? "animate-rise relative w-full rounded-2xl border border-border/40 bg-transparent p-8 sm:p-10 [text-shadow:0_1px_6px_rgb(0_0_0/0.8)] [&_input]:bg-background/45 [&_input]:backdrop-blur-sm [&_input]:[text-shadow:none] [&_textarea]:bg-background/45"
              : "animate-rise relative w-full rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 shadow-xl shadow-slate-200/70 sm:p-10 [&_label]:text-slate-700 [&_input]:border-slate-300 [&_input]:bg-white [&_input]:text-slate-900 [&_input]:placeholder:text-slate-400"
          }
        >
          <Link to="/" className="mx-auto block w-fit">
            <LogoMark size="md" className="mx-auto" />
          </Link>
          <h1 className="mt-6 text-center text-2xl font-bold">{title}</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>
        </div>
      </div>
    </div>
  );
}
