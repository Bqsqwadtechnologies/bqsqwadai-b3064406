import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { initAnalytics, primePageView, trackPageView } from "../lib/analytics";
import { AuthProvider } from "../lib/auth-context";
import { CreditsProvider } from "../lib/credits-context";
import { LiveProvider } from "../lib/live/live-context";
import { Toaster } from "../components/ui/sonner";
import { InstallAppPrompt } from "../components/InstallAppPrompt";
import { AndroidShell } from "../components/native/AndroidShell";
import { ThemeManager } from "../components/theme/ThemeManager";


function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      {
        title: "BQ Sqwad AI — The AI that grows with you",
      },
      {
        name: "description",
        content: "BQ Sqwad AI — the AI that grows with you. A unified AI operating environment for chat, vision, agents, and creation.",
      },
      { name: "author", content: "BQ Sqwad Technologies" },
      {
        name: "google-site-verification",
        content: "Sjr0KJyVMIxvUyEjLTdfCxNJgjgep03x3XXxRSUcTXM",
      },
      {
        property: "og:title",
        content: "BQ Sqwad AI",
      },
      {
        property: "og:description",
        content: "BQ Sqwad AI — the AI that grows with you. Live voice, live camera vision and an assistant that remembers.",
      },
      { property: "og:type", content: "website" },
      
      { property: "og:image", content: "https://bqsqwadai.com/icon-512.png" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "BQ Sqwad AI" },
      { name: "twitter:description", content: "BQ Sqwad AI — the AI that grows with you. Live voice, live camera vision and an assistant that remembers." },
      { name: "twitter:image", content: "https://bqsqwadai.com/icon-512.png" },
      { name: "theme-color", content: "#000000" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "application-name", content: "BQ Sqwad AI" },
      { name: "msapplication-TileColor", content: "#000000" },
      { name: "msapplication-TileImage", content: "/icon-192.png" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "BQ Sqwad AI" },
    ],
    links: [
      
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=DM+Sans:wght@400;500;600&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "icon", href: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "icon", href: "/icon-512.png", type: "image/png", sizes: "512x512" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": "https://bqsqwadai.com/#organization",
              name: "BQ Sqwad AI",
              url: "https://bqsqwadai.com",
              logo: "https://bqsqwadai.com/icon-512.png",
              description: "BQ Sqwad AI is an intelligent personal AI assistant for chat, voice, memory, creativity and daily planning.",
            },
            {
              "@type": "WebSite",
              "@id": "https://bqsqwadai.com/#website",
              name: "BQ Sqwad AI",
              url: "https://bqsqwadai.com",
              description: "BQ Sqwad AI is an intelligent personal AI assistant for chat, voice, memory, creativity, productivity, AI Studio, and device assistance—designed to grow with you.",
              publisher: { "@id": "https://bqsqwadai.com/#organization" },
            },
          ],
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  // Google Analytics 4: injected once, then one page_view per SPA navigation.
  useEffect(() => {
    primePageView(window.location.pathname + window.location.search);
    initAnalytics();
    const unsubscribe = router.subscribe("onResolved", () => {
      trackPageView(window.location.pathname + window.location.search, document.title);
    });
    return unsubscribe;
  }, [router]);

  // Production Service Worker registration
  useEffect(() => {
    // PWABuilder needs to see it active on the production domain.
    const isSWSupported = "serviceWorker" in navigator;
    const isNotApi = !window.location.pathname.startsWith("/api");

    if (isSWSupported && isNotApi) {
      const register = async () => {
        try {
          // Unregister any legacy workers that might conflict with the root scope
          const existing = await navigator.serviceWorker.getRegistrations();
          for (const reg of existing) {
            await reg.unregister();
          }

          const registration = await navigator.serviceWorker.register("/sw.js", {
            scope: "/",
            updateViaCache: "none",
          });
          
          console.log("Service Worker registered successfully with scope:", registration.scope);
          
          // Ensure it updates when possible
          registration.addEventListener("updatefound", () => {
            const newWorker = registration.installing;
            if (newWorker) {
              newWorker.addEventListener("statechange", () => {
                if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                  console.log("New Service Worker content is available; please refresh.");
                }
              });
            }
          });
        } catch (error) {
          console.error("Service Worker registration failed:", error);
        }
      };

      // Register immediately, don't wait for load event which might not fire in SPA transitions
      register();
    }
  }, []);
          // Runtime check for Service Worker response headers (Content-Type and Cache-Control)
          try {
            const swResponse = await fetch("/sw.js", { method: "HEAD", cache: "no-store" });
            const contentType = swResponse.headers.get("content-type");
            const cacheControl = swResponse.headers.get("cache-control");

            if (!contentType?.includes("application/javascript") && !contentType?.includes("text/javascript")) {
              console.warn(`[PWA] Service Worker has incorrect Content-Type: ${contentType}`);
              void import("@/lib/monitoring.functions").then(({ reportClientError }) =>
                reportClientError({
                  data: { 
                    message: `Service Worker MIME type mismatch: ${contentType}`, 
                    route: "/sw.js", 
                    kind: "pwa_config" 
                  },
                }).catch(() => undefined)
              );
            }

            if (cacheControl && !cacheControl.includes("no-cache") && !cacheControl.includes("max-age=0")) {
              console.warn(`[PWA] Service Worker might be cached by browser: ${cacheControl}`);
              // This is a common issue that prevents updates.
            }
          } catch (e) {
            // Ignore fetch errors during registration check
          }
        } catch (err) {
          console.error("Service Worker registration failed:", err);
        }

      };

      if (document.readyState === "complete") {
        void register();
      } else {
        window.addEventListener("load", register);
        return () => window.removeEventListener("load", register);
      }
    }
  }, []);

  // Install the native Android bridge when running inside the Capacitor shell.
  useEffect(() => {
    void import("@/lib/device/native").then(({ installNativeBridge }) => {
      installNativeBridge();
    });
  }, []);

  // Real browser crashes reach the administrator instead of dying silently.
  useEffect(() => {
    let last = "";
    const send = (message: string) => {
      const trimmed = message.trim().slice(0, 600);
      if (trimmed.length < 3 || trimmed === last) return;
      last = trimmed;
      void import("@/lib/monitoring.functions").then(({ reportClientError }) =>
        reportClientError({
          data: { message: trimmed, route: window.location.pathname, kind: "frontend" },
        }).catch(() => undefined),
      );
    };
    const onError = (event: ErrorEvent) => send(event.error?.stack ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      send(reason instanceof Error ? (reason.stack ?? reason.message) : String(reason));
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  // In a real implementation, we'd check a global state for maintenance
  const isMaintenance = false;

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CreditsProvider>
          <LiveProvider>
            {isMaintenance && !window.location.pathname.startsWith('/admin') ? (
              <div className="fixed inset-0 z-[9999] bg-black flex flex-col items-center justify-center p-6 text-center">
                <div className="size-20 mb-8 p-5 rounded-full bg-amber-500/10 flex items-center justify-center">
                  <svg className="size-10 text-amber-500 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <h1 className="text-3xl font-black uppercase tracking-tighter mb-4">Maintenance in Progress</h1>
                <p className="text-muted-foreground max-w-md">
                  We're currently performing scheduled system updates. BQ Sqwad AI will be back online shortly.
                </p>
              </div>
            ) : (
              <>
                <Outlet />
                <ThemeManager />
                <Toaster />

                <InstallAppPrompt />
                <AndroidShell />
              </>
            )}
          </LiveProvider>
        </CreditsProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
