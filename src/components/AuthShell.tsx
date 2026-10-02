import { useEffect, useRef, useState, type ReactNode } from "react";
import { Volume2, VolumeX } from "lucide-react";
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

  const [introDone, setIntroDone] = useState(false);
  const [muted, setMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const show =
    !!media?.enabled &&
    !!(media.videoUrl || media.posterUrl) &&
    (variant === "signup" ? media.showOnSignUp : media.showOnSignIn);

  const intro = show && !!media?.videoUrl && !introDone;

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
    if (!v.muted) void v.play().catch(() => {});
  };

  if (intro && media) {
    return (
      <div className="fixed inset-0 z-50 bg-background">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          src={media.videoUrl}
          poster={media.posterUrl || undefined}
          playsInline
          autoPlay
          onEnded={() => setIntroDone(true)}
        />
        {media.headline ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 p-6 pt-10 text-center">
            <p className="text-2xl font-bold text-foreground drop-shadow">{media.headline}</p>
            {media.subline ? <p className="mt-2 text-sm text-foreground/80 drop-shadow">{media.subline}</p> : null}
          </div>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-6 pb-10">
          <Button variant="outline" size="lg" onClick={toggleSound} className="gap-2">
            {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
            {muted ? "Tap for sound" : "Mute"}
          </Button>
          <Button variant="hero" size="lg" className="w-full max-w-sm" onClick={() => setIntroDone(true)}>
            {variant === "signup" ? "Continue to sign up" : "Continue to sign in"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-14">
      {show && media ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {media.videoUrl ? (
            <video
              className="h-full w-full object-cover"
              src={media.videoUrl}
              poster={media.posterUrl || undefined}
              muted
              loop
              autoPlay
              playsInline
            />
          ) : (
            <img src={media.posterUrl} alt="" className="h-full w-full object-cover" />
          )}
          <div className="absolute inset-0 bg-background" style={{ opacity: media.overlay / 100 }} />
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_60%_at_50%_0%,color-mix(in_oklab,var(--primary)_30%,transparent),transparent)]" />
      )}
      <div className="relative flex w-full max-w-md flex-col items-center">
        {show && media?.headline ? (
          <div className="mb-6 text-center">
            <p className="text-2xl font-bold text-foreground">{media.headline}</p>
            {media.subline ? <p className="mt-2 text-sm text-muted-foreground">{media.subline}</p> : null}
          </div>
        ) : null}
        <div className="animate-rise panel relative w-full p-8 sm:p-10">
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
