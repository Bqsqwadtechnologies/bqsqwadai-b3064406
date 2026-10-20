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
          const candidate = typeof branding?.logoUrl === "string" ? branding.logoUrl : "";
          logoUrl = /^https:\/\//i.test(candidate) ? candidate : null;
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
