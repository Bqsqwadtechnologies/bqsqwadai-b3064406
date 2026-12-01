/**
 * Receipts, credit transactions, live subscription state, and purchase verification
 * for the BQ Sqwad AI Android app.
 *
 * Everything here is read from the authoritative server records the website
 * uses — purchases, the credit ledger and resolved entitlements — scoped to the
 * signed-in caller. The app displays these values; it never calculates credits
 * or grants access itself.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser, nativeError } from "@/lib/native-api.server";

const WORKER_BASE = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

export const Route = createFileRoute("/api/native/billing")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const [
            { listPurchases, listUserTransactions, getBalance },
            { resolveEntitlements },
            { listMySubscriptions },
            { adminGetDoc },
          ] = await Promise.all([
            import("@/lib/credits.server"),
            import("@/lib/entitlements.server"),
            import("@/lib/subscriptions.server"),
            import("@/lib/firebase-admin.server"),
          ]);

          const userProfile = await adminGetDoc(`users/${user.uid}`).catch(() => null);
          const [purchases, transactions, balance, entitlements, paystackSubscriptions, playRecord] = await Promise.all([
            listPurchases(user.uid, 100).catch(() => []),
            listUserTransactions(user.uid, 100).catch(() => []),
            getBalance(user.uid),
            resolveEntitlements({
              uid: user.uid,
              email: user.email,
              isAdmin: user.isAdmin,
            }).catch(() => null),
            listMySubscriptions(user.uid).catch(() => []),
            adminGetDoc(`entitlements/${user.uid}`).catch(() => null),
          ]);

          // This is a read-only cross-provider projection. Provider IDs and
          // purchase references remain untouched; tokens/secrets are never sent
          // to the client. The server's verified provider records remain authoritative.
          const playExpiry = playRecord?.endDate ? String(playRecord.endDate) : null;
          const playActive = playRecord?.source === "play"
            && String(playRecord?.state || "").toLowerCase() === "active"
            && (!playExpiry || Date.parse(playExpiry) > Date.now());

          return Response.json({
            cardVerified: userProfile?.cardVerified === true,
            credits: balance,
            receipts: purchases,
            transactions,
            entitlements,
            billing: {
              paystack: paystackSubscriptions.map((sub) => ({
                id: sub.id,
                planId: sub.planId,
                planName: sub.planName,
                module: sub.module,
                status: sub.status,
                interval: sub.interval,
                currentPeriodEnd: sub.currentPeriodEnd,
                cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
              })),
              googlePlay: playRecord ? {
                planId: String(playRecord.planId || ""),
                productId: String(playRecord.productId || ""),
                basePlanId: playRecord.basePlanId ? String(playRecord.basePlanId) : null,
                status: playActive ? "active" : String(playRecord.state || "inactive"),
                expiresAt: playExpiry,
                autoRenewEnabled: playRecord.autoRenewEnabled === true,
              } : null,
            },
          });
        }),

      POST: async ({ request }) =>
        withNativeUser(request, async (user) => {
          let body: unknown;
          try {
            body = await request.json();
          } catch {
            return nativeError("Invalid JSON body.", 400);
          }

          const payload = body as {
            purchaseToken?: string;
            sku?: string;
            productId?: string;
            basePlanId?: string;
            offerId?: string;
            obfuscatedAccountId?: string;
          };

          const purchaseToken = String(payload.purchaseToken || "").trim();
          const productId = String(payload.productId || payload.sku || "").trim();

          if (!purchaseToken) return nativeError("Purchase token is required.", 400);
          if (!productId) return nativeError("Product ID is required.", 400);

          const authHeader = request.headers.get("Authorization") || "";
          const response = await fetch(`${WORKER_BASE}/play/verify`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: authHeader,
            },
            body: JSON.stringify({
              productId,
              purchaseToken,
              basePlanId: String(payload.basePlanId || ""),
              offerId: String(payload.offerId || ""),
              obfuscatedAccountId: String(payload.obfuscatedAccountId || user.uid),
            }),
          });

          const result = await response.json();
          return Response.json(result, { status: response.status });
        }),
    },
  },
});
