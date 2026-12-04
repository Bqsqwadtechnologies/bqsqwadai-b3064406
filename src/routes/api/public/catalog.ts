/**
 * Shared plan, payment and integration catalogue — read-only and public.
 *
 * The website is the single source of truth: everything here comes from the
 * administrator-configured backend documents (credit pricing, business tiers
 * and add-ons, organization plans, payment plans). Any other client reads the
 * SAME values from this endpoint, so no price, credit allowance or plan can be
 * hardcoded anywhere else.
 *
 *   GET /api/public/catalog
 *     → { pricing, business (tiers only), organizationPlans, paymentPlans, integrations }
 */
import { createFileRoute } from "@tanstack/react-router";
import { BQ_PLANS, INTERVAL_LABEL } from "@/lib/paystack-plans";
import { TEAM_CREDIT_PACKAGES } from "@/lib/teams";
import { CHANNEL_LABEL, type ChannelKind } from "@/lib/business-catalog";

/**
 * Channel availability, reported honestly: a channel is only "connectable"
 * when this backend genuinely has a working integration path for it. The
 * remaining providers are declared unavailable rather than pretended to work.
 */
function integrations() {
  const connectable: Record<ChannelKind, boolean> = {
    widget: true,
    telegram: true,
    // Meta channels require the business owner's own approved app credentials.
    whatsapp: false,
    messenger: false,
    instagram: false,
  };
  const rows = (Object.keys(CHANNEL_LABEL) as ChannelKind[]).map((kind) => ({
    id: kind,
    label: CHANNEL_LABEL[kind],
    status: connectable[kind] ? ("available" as const) : ("not_available_yet" as const),
    requiresOwnCredentials: kind !== "widget",
  }));
  return rows;
}

export const Route = createFileRoute("/api/public/catalog")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const [{ getPricing }, business, organization] = await Promise.all([
            import("@/lib/credits.server"),
            import("@/lib/business.server"),
            import("@/lib/organization.server"),
          ]);
          const [pricing, businessPricing, organizationPlans] = await Promise.all([
            getPricing(),
            business.getBusinessPricing(),
            organization.listPlans().catch(() => []),
          ]);

          return Response.json(
            {
              pricing,
              // Business add-ons are sold only inside the Business AI workspace,
              // never in the main public catalogue.
              business: {
                currency: businessPricing.currency,
                trialDays: businessPricing.trialDays,
                trialDaysYearly: businessPricing.trialDaysYearly,
                tiersVersion: businessPricing.tiersVersion,
                tiers: businessPricing.tiers,
                updatedAt: businessPricing.updatedAt,
              },
              organizationPlans,
              teamCreditPackages: TEAM_CREDIT_PACKAGES,
              // Credit subscriptions and Business tiers only; retired consumer
              // plans stay resolvable server-side for existing subscribers.
              paymentPlans: BQ_PLANS.filter((plan) => plan.active).map((plan) => ({
                ...plan,
                intervalLabel: INTERVAL_LABEL[plan.billingInterval],
              })),
              integrations: integrations(),
            },
            { headers: { "cache-control": "public, max-age=60" } },
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not load the catalogue.";
          return Response.json({ error: message }, { status: 503 });
        }
      },
    },
  },
});
