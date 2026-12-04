/**
 * Google Play products the Android app may offer, served by the website backend.
 *
 *   GET /api/native/play-catalog[?context=organization]
 *     -> { version, products: [{ planId, productId, basePlanId, productType, ... }] }
 *
 * Only auto-renewing monthly/yearly base plans and one-time packs are listed;
 * Google Play supplies the localized price at checkout.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

export const Route = createFileRoute("/api/native/play-catalog")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async () => {
          const { playCatalogForApp } = await import("@/lib/google-play.server");
          const context = new URL(request.url).searchParams.get("context");
          return Response.json(await playCatalogForApp(context), {
            headers: { "cache-control": "no-store" },
          });
        }),
    },
  },
});
