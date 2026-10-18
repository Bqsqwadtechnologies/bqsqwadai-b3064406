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

  const [muted, setMuted] = useState(false);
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

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-14">
      {show && media ? (
        <div className="pointer-events-none fixed inset-0" aria-hidden>
          {media.videoUrl ? (
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              src={media.videoUrl}
              poster={media.posterUrl || undefined}
              loop
              autoPlay
              playsInline
            />
          ) : (
            <img src={media.posterUrl} alt="" className="h-full w-full object-cover" />
          )}
          
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_60%_at_50%_0%,color-mix(in_oklab,var(--primary)_30%,transparent),transparent)]" />
      )}
      {intro ? (
        <div className="fixed right-4 top-4 z-20 flex gap-2">
          <Button variant="outline" size="sm" onClick={togglePlay} className="gap-2" aria-label={paused ? "Play video" : "Pause video"}>
            {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
            {paused ? "Play" : "Pause"}
          </Button>
          <Button variant="outline" size="sm" onClick={toggleSound} className="gap-2">
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            {muted ? "Tap for sound" : "Mute"}
          </Button>
        </div>
      ) : null}
      <div className="relative flex w-full max-w-md flex-col items-center">
        {show && media?.headline ? (
          <div className="mb-6 text-center">
            <p className="text-2xl font-bold text-foreground">{media.headline}</p>
            {media.subline ? <p className="mt-2 text-sm text-muted-foreground">{media.subline}</p> : null}
          </div>
        ) : null}
        <div className={intro ? "animate-rise relative w-full p-8 sm:p-10 [text-shadow:0_1px_6px_rgb(0_0_0/0.8)]" : "animate-rise panel relative w-full p-8 sm:p-10"}>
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
