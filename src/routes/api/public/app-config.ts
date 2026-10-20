import { createFileRoute } from "@tanstack/react-router";

const WORKER = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

export const Route = createFileRoute("/api/public/app-config")({
  server: {
    handlers: {
      GET: async () => {
        let logoUrl: string | null = null;
        try {
          const admin = await import("@/lib/firebase-admin.server");
          const branding = await admin.adminGetDoc("config/appConfig").catch(() => null) as Record<string, unknown> | null;
          // AdminBranding writes logoUrl. If that field exists, it is canonical:
          // a null value means the owner intentionally reset branding and must
          // not fall through to an older notificationLogoUrl. Only legacy docs
          // without logoUrl use the notificationLogoUrl compatibility field.
          const hasCanonicalLogo = Boolean(
            branding && Object.prototype.hasOwnProperty.call(branding, "logoUrl"),
          );
          const candidate: unknown = hasCanonicalLogo ? branding?.logoUrl : branding?.notificationLogoUrl;
          if (typeof candidate === "string" && /^https:\/\//i.test(candidate)) {
            try {
              const parsed = new URL(candidate);
              const allowedStorageHosts: string[] = ["firebasestorage.googleapis.com", "storage.googleapis.com"];
              if (
                allowedStorageHosts.includes(parsed.hostname) ||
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
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        try {
          const upstream = await fetch(WORKER + "/public/app-config", {
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: controller.signal,
          });
          if (!upstream.ok) {
            return Response.json({ chatBackgroundUrl: null, logoUrl }, {
              status: 200,
              headers: { "cache-control": "private, no-store" },
            });
          }
          const data = await upstream.json() as { chatBackgroundUrl?: unknown };
          const backgroundCandidate: unknown = data.chatBackgroundUrl;
          const chatBackgroundUrl = typeof backgroundCandidate === "string" && backgroundCandidate.startsWith("https://")
            ? backgroundCandidate : null;
          return Response.json({ chatBackgroundUrl, logoUrl }, {
            headers: { "cache-control": "private, no-store" },
          });
        } catch {
          return Response.json({ chatBackgroundUrl: null, logoUrl }, {
            status: 200,
            headers: { "cache-control": "private, no-store" },
          });
        } finally {
          clearTimeout(timeout);
        }
      },
    },
  },
});
