import { useEffect, useState, type ReactNode } from "react";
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

  const show =
    !!media?.enabled &&
    !!(media.videoUrl || media.posterUrl) &&
    (variant === "signup" ? media.showOnSignUp : media.showOnSignIn);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-14">
      {show && media ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {media.videoUrl ? (
            <video
              className="h-full w-full object-cover"
              src={media.videoUrl}
              poster={media.posterUrl || undefined}
              autoPlay
              muted
              loop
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
