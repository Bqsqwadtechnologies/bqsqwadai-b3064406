import type { ReactNode } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useThemeStore } from "@/lib/theme-store";

import { AnnouncementBanner } from "@/components/AnnouncementBanner";

export function Layout({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const { theme } = useThemeStore();
  
  const wallpaperLayer = theme.wallpaper ? (
    <>
      <div className="fixed inset-0 pointer-events-none z-[-1]" style={{ 
        backgroundImage: `url(${theme.wallpaper})`,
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
      <div className="flex h-dvh flex-col overflow-hidden relative">
        {wallpaperLayer}
        <AnnouncementBanner />
        <main className="min-h-0 flex-1 relative z-10">{children}</main>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen flex-col relative">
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
          <span className="mb-4 inline-block rounded-full border border-neon/40 px-3 py-1 text-xs tracking-widest text-neon uppercase">
            {eyebrow}
          </span>
        )}
        <h1 className="text-3xl font-bold sm:text-5xl">{title}</h1>
        {description && (
          <p className="mx-auto mt-4 max-w-2xl text-sm text-muted-foreground sm:text-base">
            {description}
          </p>
        )}
      </div>
    </section>
  );
}
