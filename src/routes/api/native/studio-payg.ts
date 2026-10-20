/**
 * Native read-only projection of the website's canonical Studio PAYG wallet.
 * Android never reads or writes wallet balances directly in Firestore.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

export const Route = createFileRoute("/api/native/studio-payg")({
  server: {
    handlers: {
      GET: async ({ request }) => withNativeUser(request, async (user) => {
        const url = new URL(request.url);
        const orgId = String(url.searchParams.get("orgId") || "").trim();
        const organizationApi = await import("@/lib/organization.server");
        if (!orgId) {
          const organizations = await organizationApi.listMyOrganizations(user);
          return Response.json({ organizations: organizations.map((org) => ({ id: org.id, name: org.name, ownerUid: org.ownerUid })) });
        }
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId)) {
          return Response.json({ error: "A valid organization ID is required." }, { status: 400 });
        }
        const { requireMembership } = organizationApi;
        await requireMembership(user, orgId, "org.read");
        const payg = await import("@/lib/studio-payg.server");
        const [settings, account, rates, ledger] = await Promise.all([
          payg.getSettings(),
          payg.getAccount(orgId),
          payg.listRates(),
          payg.listLedger(orgId, 25),
        ]);
        return Response.json({
          orgId,
          account,
          settings: {
            enabled: settings.enabled,
            currency: settings.currency,
            minDeposit: settings.minDeposit,
            depositPresets: settings.depositPresets,
          },
          rates: rates.filter((rate) => rate.active),
          ledger,
          source: "studioPaygAccounts",
        });
      }),
    },
  },
});
