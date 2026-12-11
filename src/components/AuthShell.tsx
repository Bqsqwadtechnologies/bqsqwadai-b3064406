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

  // Sound is ON by default. A visitor's choice to mute is remembered on this device.
  const MUTE_KEY = "bq-auth-video-muted";
  const [muted, setMuted] = useState(false);
  const userMutedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const show =
    !!media?.enabled &&
    !!(media.videoUrl || media.posterUrl) &&
    (variant === "signup" ? media.showOnSignUp : media.showOnSignIn);

  const intro = show && !!media?.videoUrl;

  useEffect(() => {
    try {
      userMutedRef.current = window.localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      userMutedRef.current = false;
    }
  }, []);

  // Start with sound. Browsers that block audible autoplay start the video
  // silently, then sound turns on at the visitor's first tap, click or key press
  // (unless they chose to mute).
  useEffect(() => {
    const v = videoRef.current;
    if (!intro || !v) return;
    let cancelled = false;
    const wantSound = !userMutedRef.current;
    const unlock = (event: Event) => {
      if (cancelled || userMutedRef.current) return;
      // The sound/pause buttons handle themselves.
      const target = event.target as Element | null;
      if (target?.closest?.("[data-auth-video-controls]")) return;
      v.muted = false;
      v.volume = 1;
      setMuted(false);
      void v.play().catch(() => {});
      detach();
    };
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    const detach = () => events.forEach((e) => document.removeEventListener(e, unlock, true));
    v.muted = !wantSound;
    v.volume = 1;
    setMuted(!wantSound);
    v.play()
      .catch(() => {
        if (cancelled) return;
        v.muted = true;
        setMuted(true);
        void v.play().catch(() => {});
        if (wantSound) events.forEach((e) => document.addEventListener(e, unlock, { capture: true }));
      });
    return () => {
      cancelled = true;
      detach();
    };
  }, [intro]);

  const toggleSound = () => {
    const v = videoRef.current;
    if (!v) return;
    const nextMuted = !v.muted;
    v.muted = nextMuted;
    userMutedRef.current = nextMuted;
    try {
      window.localStorage.setItem(MUTE_KEY, nextMuted ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
    setMuted(nextMuted);
    if (!nextMuted) { v.volume = 1; void v.play().catch(() => {}); setPaused(false); }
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
              playsInline
              preload="auto"
              onError={() => setMediaFailed(true)}
            />
          ) : (
            <img src={media.posterUrl} alt="" className="h-full w-full object-cover" onError={() => setMediaFailed(true)} />
          )}
          <div className="absolute inset-0 bg-background" style={{ opacity: overlay }} />
        </div>
      ) : null}
      {intro && !mediaFailed ? (
        <div data-auth-video-controls className="fixed right-4 top-4 z-20 flex gap-2">
          <Button variant="outline" size="sm" onClick={togglePlay} className="gap-2 bg-background/60 backdrop-blur" aria-label={paused ? "Play background video" : "Pause background video"}>
            {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
            {paused ? "Play" : "Pause"}
          </Button>
          <Button variant="outline" size="sm" onClick={toggleSound} className="gap-2 bg-background/60 backdrop-blur" aria-label={muted ? "Turn video sound on" : "Mute video"} aria-pressed={!muted}>
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            {muted ? "Sound on" : "Mute"}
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
        <div className="animate-rise relative w-full rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 shadow-xl shadow-slate-200/70 sm:p-10 [&_label]:text-slate-700 [&_input]:border-slate-300 [&_input]:bg-white [&_input]:text-slate-900 [&_input]:placeholder:text-slate-400 [&_textarea]:border-slate-300 [&_textarea]:bg-white [&_textarea]:text-slate-900">
          <Link to="/" className="mx-auto block w-fit">
            <LogoMark size="md" className="mx-auto" />
          </Link>
          <h1 className="mt-6 text-center text-2xl font-bold text-slate-950">{title}</h1>
          <p className="mt-2 text-center text-sm text-slate-600">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>
        </div>
      </div>
    </div>
  );
}
