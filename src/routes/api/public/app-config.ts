import { createFileRoute } from "@tanstack/react-router";

const WORKER = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

export const Route = createFileRoute("/api/public/app-config")({
  server: {
    handlers: {
      GET: async () => {
        let logoUrl: string | null = null;
        try {
          const admin = await import("@/lib/firebase-admin.server");
          const branding = await admin.adminGetDoc("config/appConfig").catch(() => null);
          // AdminBranding's current upload flow writes logoUrl. Prefer it over
          // notificationLogoUrl so an older, stale notification-only value
          // cannot override the logo the administrator just uploaded.
          const candidates = [branding?.logoUrl, branding?.notificationLogoUrl];
          for (const value of candidates) {
            if (typeof value !== "string" || !/^https:\/\//i.test(value)) continue;
            try {
              const parsed = new URL(value);
              if (
                ["firebasestorage.googleapis.com", "storage.googleapis.com"].includes(parsed.hostname) ||
                parsed.hostname === "bqsqwadai.com" ||
                parsed.hostname.endsWith(".bqsqwadai.com")
              ) {
                logoUrl = parsed.href;
                break;
              }
            } catch {
              // Ignore malformed stored URLs and try the next configured value.
            }
          }
        } catch {
          // Keep public configuration available even if the optional brand logo cannot be read.
        }
        try {
          const upstream = await fetch(WORKER + "/public/app-config", {
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: AbortSignal.timeout(8000),
          });
          if (!upstream.ok) {
            return Response.json({ chatBackgroundUrl: null, logoUrl }, {
              status: 200,
              headers: { "cache-control": "private, no-store" },
            });
          }
          const data = await upstream.json() as { chatBackgroundUrl?: unknown };
          const candidate = typeof data.chatBackgroundUrl === "string" && data.chatBackgroundUrl.startsWith("https://")
            ? data.chatBackgroundUrl : null;
          return Response.json({ chatBackgroundUrl: candidate, logoUrl }, {
            headers: { "cache-control": "private, no-store" },
          });
        } catch {
          return Response.json({ chatBackgroundUrl: null, logoUrl }, {
            status: 200,
            headers: { "cache-control": "private, no-store" },
          });
        }
      },
    },
  },
});
