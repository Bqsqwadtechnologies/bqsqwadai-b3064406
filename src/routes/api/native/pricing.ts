/**
 * Pricing and plan configuration for the BQ Sqwad AI Android app.
 *
 * The app must never hard-code prices: it reads the same admin-controlled
 * pricing document the website reads, so a price change in the admin dashboard
 * reaches the phone without a new app release. Read-only and public — it
 * contains no personal data and no secrets.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/native/pricing")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { getPricing } = await import("@/lib/credits.server");
          const pricing = await getPricing();
          return Response.json(
            { pricing },
            { headers: { "cache-control": "public, max-age=60" } },
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not load pricing.";
          return Response.json({ error: message }, { status: 503 });
        }
      },
    },
  },
});
