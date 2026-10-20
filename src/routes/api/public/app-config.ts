import { createFileRoute } from "@tanstack/react-router";

const WORKER = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

export const Route = createFileRoute("/api/public/app-config")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const upstream = await fetch(WORKER + "/public/app-config", {
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: AbortSignal.timeout(8000),
          });
          if (!upstream.ok) {
            return Response.json({ chatBackgroundUrl: null }, {
              status: 200,
              headers: { "cache-control": "private, no-store" },
            });
          }
          const data = await upstream.json() as { chatBackgroundUrl?: unknown };
          const candidate = typeof data.chatBackgroundUrl === "string" && data.chatBackgroundUrl.startsWith("https://")
            ? data.chatBackgroundUrl : null;
          return Response.json({ chatBackgroundUrl: candidate }, {
            headers: { "cache-control": "private, no-store" },
          });
        } catch {
          // The shared background is an enhancement; it must never block page rendering.
          return Response.json({ chatBackgroundUrl: null }, {
            headers: { "cache-control": "private, no-store" },
          });
        }
      },
    },
  },
});
