import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useThemeStore } from "@/lib/theme-store";

import { AnnouncementBanner } from "@/components/AnnouncementBanner";

export function Layout({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const { theme } = useThemeStore();
  const [sharedChatBackground, setSharedChatBackground] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const refreshSharedBackground = async () => {
      try {
        const response = await fetch("https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/public/app-config", { cache: "no-store" });
        if (!response.ok) return;
        const config = await response.json() as { chatBackgroundUrl?: string | null };
        if (active) setSharedChatBackground(typeof config.chatBackgroundUrl === "string" && config.chatBackgroundUrl.startsWith("https://") ? config.chatBackgroundUrl : null);
      } catch {
        // A network outage should not remove the user's saved appearance.
      }
    };
    void refreshSharedBackground();
    const timer = window.setInterval(() => void refreshSharedBackground(), 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  // Personal wallpaper remains an override; the admin-configured BQ background
  // is shared across the Android app and website when no personal wallpaper is set.
  const effectiveWallpaper = theme.wallpaper || sharedChatBackground;

  const wallpaperLayer = effectiveWallpaper ? (
    <>
      <div className="fixed inset-0 pointer-events-none z-[-1]" style={{ 
        backgroundImage: `url(${effectiveWallpaper})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
        opacity: theme.opacity,
        filter: `blur(${theme.blur}px) brightness(${theme.brightness})`
      }} />
      {theme.overlay > 0 && (
        <div className="fixed inset-0 pointer-events-none z-[-1]" style={{ 
          backgroundColor: theme.id === 'light' ? 'white' : 'black',
          opacity: theme.overlay
        }} />
      )}
    </>
  ) : null;


  if (bare) {
    return (
      <div className="flex min-h-dvh flex-col relative overflow-y-visible">
        {wallpaperLayer}
        <main className="min-h-0 flex-1 relative z-10">{children}</main>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen flex-col relative overflow-y-visible">
      {wallpaperLayer}
      <Navbar />
      <AnnouncementBanner />
      <main className="flex-1 relative z-10">{children}</main>
      <Footer />
    </div>
  );
}


export function PageHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
}) {
  return (
    <section className="relative overflow-hidden border-b border-border/60">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_-20%,color-mix(in_oklab,var(--primary)_28%,transparent),transparent)]" />
      <div className="animate-rise relative mx-auto max-w-3xl px-4 py-16 text-center sm:px-6 sm:py-20">
        {eyebrow && (
          <span className="mb-6 inline-block rounded-full border border-neon/60 px-4 py-1.5 text-[0.8rem] font-black tracking-[0.2em] text-neon uppercase bg-neon/10">
            {eyebrow}
          </span>
        )}
        <h1 className="text-4xl font-black sm:text-6xl tracking-tight text-white mb-6 leading-tight">{title}</h1>
        {description && (
          <p className="mx-auto max-w-2xl text-lg font-medium text-white/90 sm:text-xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
    </section>
  );
}
