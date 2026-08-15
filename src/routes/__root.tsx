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
import { Toaster } from "../components/ui/sonner";
import { InstallAppPrompt } from "../components/InstallAppPrompt";
import { AndroidShell } from "../components/native/AndroidShell";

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
        title:
          "BQ Sqwad AI — The AI that grows with you",
      },
      {
        name: "description",
        content:
          "BQ Sqwad AI is an intelligent personal AI assistant for chat, voice, memory, creativity, productivity, AI Studio, and device assistance—designed to grow with you.",
      },
      { name: "author", content: "BQ Sqwad Technologies" },
      {
        name: "google-site-verification",
        content: "Sjr0KJyVMIxvUyEjLTdfCxNJgjgep03x3XXxRSUcTXM",
      },
      {
        property: "og:title",
        content: "BQ Sqwad AI — The AI that grows with you",
      },
      {
        property: "og:description",
        content: "Intelligent personal AI assistant designed to grow with you. Chat, voice, vision, and creativity all in one place.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bqsqwadai.com/" },
      { property: "og:image", content: "https://bqsqwadai.com/icon-512.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "BQ Sqwad AI — The AI that grows with you" },
      { name: "twitter:description", content: "Intelligent personal AI assistant designed to grow with you." },
      { name: "twitter:image", content: "https://bqsqwadai.com/icon-512.png" },
    ],
    links: [
      { rel: "canonical", href: "https://bqsqwadai.com/" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
        property: "og:title",
        content:
          "BQ Sqwad AI — The AI that grows with you",
      },
      {
        property: "og:description",
        content:
          "BQ Sqwad AI is an intelligent personal AI assistant for chat, voice, memory, creativity, productivity, AI Studio, and device assistance—designed to grow with you.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "BQ Sqwad AI" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:title",
        content:
          "BQ Sqwad AI — The AI that grows with you",
      },
      {
        name: "twitter:description",
        content:
          "BQ Sqwad AI is an intelligent personal AI assistant for chat, voice, memory, creativity, productivity, AI Studio, and device assistance—designed to grow with you.",
      },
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
      { rel: "manifest", href: "/manifest.webmanifest" },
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
              description:
                "BQ Sqwad AI is an intelligent personal AI assistant for chat, voice, memory, creativity and daily planning.",
            },
            {
              "@type": "WebSite",
              "@id": "https://bqsqwadai.com/#website",
              name: "BQ Sqwad AI",
              url: "https://bqsqwadai.com",
              description:
                "BQ Sqwad AI is an intelligent personal AI assistant for chat, voice, memory, creativity, productivity, AI Studio, and device assistance—designed to grow with you.",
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
            if (reg.scope !== window.location.origin + "/") {
              await reg.unregister();
            }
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
  // In a browser or installed PWA this is a no-op and every surface keeps using
  // its web fallbacks.
  useEffect(() => {
    void import("@/lib/device/native").then(({ installNativeBridge }) => {
      installNativeBridge();
    });
  }, []);

  // Real browser crashes reach the administrator instead of dying silently in
  // the user's console. Throttling and de-duplication happen server-side.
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

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CreditsProvider>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
          <Toaster />
          <InstallAppPrompt />
          <AndroidShell />
        </CreditsProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
