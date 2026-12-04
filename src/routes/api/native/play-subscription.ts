/**
 * Google Play subscription management info for the signed-in user.
 *
 *   GET /api/native/play-subscription
 *
 * Google Play is authoritative for auto-renewal and payment methods; this only
 * reports the verified state and the Play Store management links.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

const PACKAGE_NAME = "com.bqsqwad.ai.app";

export const Route = createFileRoute("/api/native/play-subscription")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const { adminGetDoc } = await import("@/lib/firebase-admin.server");
          const root = await adminGetDoc(`entitlements/${user.uid}`).catch(() => null);
          const endDate = root?.endDate ? String(root.endDate) : root?.expiresAt ? String(root.expiresAt) : null;
          const isPlay = ["play", "google_play", "google_play_aggregate"].includes(String(root?.source || ""));
          const productId = String(root?.productId || root?.planId || "");
          const hasSubscription =
            isPlay &&
            root?.active !== false &&
            String(root?.state || "").toLowerCase() === "active" &&
            Boolean(productId) &&
            (!endDate || Date.parse(endDate) > Date.now());
          return Response.json({
            ok: true,
            provider: "google_play",
            hasSubscription,
            autoRenewEnabled: hasSubscription ? root?.autoRenewEnabled === true : false,
            state: String(root?.state || ""),
            renewalState: String(root?.renewalState || ""),
            endDate,
            managementUrl: hasSubscription
              ? `https://play.google.com/store/account/subscriptions?sku=${encodeURIComponent(productId)}&package=${PACKAGE_NAME}`
              : null,
            paymentMethodManagementUrl: hasSubscription ? "https://play.google.com/store/paymentmethods" : null,
            note: "Google Play is authoritative for auto-renewal and payment methods.",
          });
        }),
    },
  },
});
