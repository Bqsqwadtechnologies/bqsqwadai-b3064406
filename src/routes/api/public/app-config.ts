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
          // AdminBranding writes logoUrl. If that field exists, it is canonical:
          // a null value means the owner intentionally reset branding and must
          // not fall through to an older notificationLogoUrl. Only legacy docs
          // without logoUrl use the notificationLogoUrl compatibility field.
          const hasCanonicalLogo = Boolean(
            branding && Object.prototype.hasOwnProperty.call(branding, "logoUrl"),
          );
          const candidate = hasCanonicalLogo ? branding?.logoUrl : branding?.notificationLogoUrl;
          if (typeof candidate === "string" && /^https:\/\//i.test(candidate)) {
            try {
              const parsed = new URL(candidate);
              if (
                ["firebasestorage.googleapis.com", "storage.googleapis.com"].includes(parsed.hostname) ||
                parsed.hostname === "bqsqwadai.com" ||
                parsed.hostname.endsWith(".bqsqwadai.com")
              ) {
                logoUrl = parsed.href;
              }
            } catch {
              // Ignore malformed stored URLs.
            }
          }
        } catch {
          // Keep public configuration available if the optional logo cannot be read.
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
