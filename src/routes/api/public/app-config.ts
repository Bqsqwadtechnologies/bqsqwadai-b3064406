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
          // Keep compatibility with the existing Admin Branding upload (logoUrl),
          // while also accepting an explicitly named notificationLogoUrl if set.
          const candidate = typeof branding?.notificationLogoUrl === "string"
            ? branding.notificationLogoUrl
            : typeof branding?.logoUrl === "string" ? branding.logoUrl : "";
          if (/^https:\/\//i.test(candidate)) {
            const parsed = new URL(candidate);
            if (["firebasestorage.googleapis.com", "storage.googleapis.com"].includes(parsed.hostname) ||
                parsed.hostname === "bqsqwadai.com" || parsed.hostname.endsWith(".bqsqwadai.com")) {
              logoUrl = parsed.href;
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
