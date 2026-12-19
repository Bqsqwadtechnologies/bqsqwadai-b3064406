import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useThemeStore } from "@/lib/theme-store";
import { useRouterState } from "@tanstack/react-router";

import { AnnouncementBanner } from "@/components/AnnouncementBanner";

export function Layout({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const { theme } = useThemeStore();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isChatRoute = pathname === "/chat" || pathname.startsWith("/chat/");
  const [sharedChatBackground, setSharedChatBackground] = useState<string | null>(null);
  const [brandLogoUrl, setBrandLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const refreshSharedBackground = async () => {
      try {
        const response = await fetch("/api/public/app-config", { cache: "no-store" });
        if (!response.ok) return;
        const config = await response.json() as { chatBackgroundUrl?: string | null; logoUrl?: string | null };
        if (!active) return;
        setSharedChatBackground(typeof config.chatBackgroundUrl === "string" && config.chatBackgroundUrl.startsWith("https://") ? config.chatBackgroundUrl : null);
        setBrandLogoUrl(typeof config.logoUrl === "string" && config.logoUrl.startsWith("https://") ? config.logoUrl : null);
      } catch {
        // A network outage should not remove the user's saved appearance.
      }
    };
    void refreshSharedBackground();
    // Branding rarely changes: refresh every 15 minutes, only while the tab is visible.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshSharedBackground();
    }, 15 * 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  // A member's explicitly uploaded wallpaper takes precedence for their account.
  // The shared admin background is the fallback for accounts without a personal image.
  // Chat backgrounds belong only to Main Chat. Never pin a chat wallpaper/logo
  // behind the entire public site, account pages, or workspace routes.
  const isBrandLogoBackground = (candidate: string | null | undefined) => {
    if (!candidate) return false;
    try {
      const parsed = new URL(candidate, "https://bqsqwadai.com");
      parsed.search = "";
      if (brandLogoUrl) {
        const configuredLogo = new URL(brandLogoUrl, "https://bqsqwadai.com");
        configuredLogo.search = "";
        if (parsed.href.toLowerCase() === configuredLogo.href.toLowerCase()) return true;
      }
      const fileName = decodeURIComponent(parsed.pathname.split("/").pop() || "").toLowerCase();
      return /(?:^|[-_.])(?:bq[-_]?logo|logo|icon(?:[-_]\d+)?|favicon|apple-touch-icon)(?:[-_.]|$)/i.test(fileName);
    } catch {
      return false;
    }
  };
  const personalWallpaper = isChatRoute && !isBrandLogoBackground(theme.wallpaper) ? theme.wallpaper : null;
  const sharedWallpaper = isChatRoute && !isBrandLogoBackground(sharedChatBackground) ? sharedChatBackground : null;
  const effectiveWallpaper = personalWallpaper || sharedWallpaper;

  const wallpaperLayer = effectiveWallpaper ? (
    <>
      <div className="fixed inset-0 pointer-events-none z-0" style={{ 
        backgroundImage: `url(${effectiveWallpaper})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
        opacity: theme.opacity,
        filter: `blur(${theme.blur}px) brightness(${theme.brightness})`
      }} />
      {theme.overlay > 0 && (
        <div className="fixed inset-0 pointer-events-none z-0" style={{ 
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
        <h1 className="text-4xl font-black sm:text-6xl tracking-tight text-slate-950 mb-6 leading-tight">{title}</h1>
        {description && (
          <p className="mx-auto max-w-2xl text-lg font-medium text-slate-600 sm:text-xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
    </section>
  );
}
