/**
 * Public model catalog projection (Prompt G).
 *
 * Returns only display fields + lock state for the current user.
 * Never exposes provider model IDs or prices.
 *
 *   GET /api/public/models
 *     Authorization: Bearer <Firebase ID token> (optional for anonymous default)
 *     → { models: PublicModelProjection[], defaultModelKey: string }
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/models")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { getPublicModelsForUser } = await import("@/lib/ai-model-catalog.server");

          let balance = 0;
          let hasPurchasedCredits = false;

          const authHeader = request.headers.get("authorization") ?? "";
          const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

          if (token) {
            try {
              const { verifyIdToken } = await import("@/lib/firebase-admin.server");
              const decoded = await verifyIdToken(token);
              const uid = decoded.uid;
              const { getBalance } = await import("@/lib/credits.server");
              const bal = await getBalance(uid);
              balance = typeof bal?.total === "number" ? bal.total : Number(bal) || 0;
              // hasPurchasedCredits: paid balance or active paid plan, never only free credit
              hasPurchasedCredits = Boolean(
                ((bal as { purchased?: number })?.purchased ?? 0) > 0 ||
                  (bal as { hasPaidPlan?: boolean })?.hasPaidPlan,
              );
            } catch {
              // Treat as anonymous / free-only
            }
          }

          const models = await getPublicModelsForUser({ balance, hasPurchasedCredits });
          const defaultModelKey =
            models.find((m) => m.modelKey === "bq-7-star" && !m.locked)?.modelKey ??
            models.find((m) => !m.locked)?.modelKey ??
            "bq-7-star";

          return Response.json(
            { models, defaultModelKey },
            { headers: { "cache-control": "private, max-age=30" } },
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not load models.";
          return Response.json({ error: message }, { status: 503 });
        }
      },
    },
  },
});
