/**
 * Receipts, credit transactions and live subscription state for the BQ Sqwad AI
 * Android app.
 *
 * Everything here is read from the authoritative server records the website
 * uses — purchases, the credit ledger and resolved entitlements — scoped to the
 * signed-in caller. The app displays these values; it never calculates credits
 * or grants access itself.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

export const Route = createFileRoute("/api/native/billing")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const [{ listPurchases, listUserTransactions, getBalance }, { resolveEntitlements }] =
            await Promise.all([
              import("@/lib/credits.server"),
              import("@/lib/entitlements.server"),
            ]);

          const [purchases, transactions, balance, entitlements] = await Promise.all([
            listPurchases(user.uid, 100).catch(() => []),
            listUserTransactions(user.uid, 100).catch(() => []),
            getBalance(user.uid),
            resolveEntitlements({
              uid: user.uid,
              email: user.email,
              isAdmin: user.isAdmin,
            }).catch(() => null),
          ]);

          return Response.json({
            credits: balance,
            receipts: purchases,
            transactions,
            entitlements,
          });
        }),
    },
  },
});
