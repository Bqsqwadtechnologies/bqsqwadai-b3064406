import { createFileRoute } from "@tanstack/react-router";
import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Google Play Real-time Developer Notifications (RTDN), delivered by a Cloud Pub/Sub
 * push subscription.
 *
 * Public by necessity: every request must carry a Google-signed OIDC token from the
 * push subscription's service account. Required env:
 *   PLAY_RTDN_AUDIENCE         audience configured on the push subscription (usually this URL)
 *   PLAY_RTDN_PUSH_SA_EMAIL    service account email configured on the push subscription
 *
 * Notifications are only hints: state is always re-read from the Play Developer API.
 * Renewals grant credit-plan credits once per billing cycle (keyed on order ID) and keep
 * every Google Play subscription's entitlement in sync.
 */
const PACKAGE_NAME = "com.bqsqwad.ai.app";
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

type DeveloperNotification = {
  packageName?: string;
  eventTimeMillis?: string;
  subscriptionNotification?: { notificationType?: number; purchaseToken?: string; subscriptionId?: string };
  oneTimeProductNotification?: { notificationType?: number; purchaseToken?: string; sku?: string };
  voidedPurchaseNotification?: { purchaseToken?: string; orderId?: string; productType?: number };
  testNotification?: { version?: string };
};

async function verifyPushToken(request: Request): Promise<boolean> {
  const audience = process.env.PLAY_RTDN_AUDIENCE;
  const pushEmail = process.env.PLAY_RTDN_PUSH_SA_EMAIL;
  if (!audience || !pushEmail) {
    console.error("play_rtdn_not_configured: set PLAY_RTDN_AUDIENCE and PLAY_RTDN_PUSH_SA_EMAIL");
    return false;
  }
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience,
    });
    return payload.email === pushEmail && payload.email_verified === true;
  } catch {
    return false;
  }
}

const ack = (body: Record<string, unknown>) => Response.json({ ok: true, ...body });

export const Route = createFileRoute("/api/public/play-rtdn")({
  server: {
    handlers: {
      GET: async () => new Response("Google Play RTDN endpoint. POST only.", { status: 405 }),

      POST: async ({ request }) => {
        if (!(await verifyPushToken(request))) {
          return new Response("Unauthorized", { status: 401 });
        }

        let notification: DeveloperNotification;
        try {
          const envelope = (await request.json()) as { message?: { data?: string; messageId?: string } };
          const data = envelope.message?.data;
          if (!data) return ack({ ignored: "no_data" });
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          notification = JSON.parse(new TextDecoder().decode(bytes)) as DeveloperNotification;
        } catch {
          // Malformed messages can never succeed; acknowledge so Pub/Sub stops retrying.
          return ack({ ignored: "malformed" });
        }

        if (notification.packageName && notification.packageName !== PACKAGE_NAME) {
          return ack({ ignored: "other_package" });
        }
        if (notification.testNotification) return ack({ test: true });

        const sub = notification.subscriptionNotification;
        if (!sub?.purchaseToken) {
          // One-time products are credited when the app verifies them; voided one-time purchases are logged only.
          if (notification.voidedPurchaseNotification) {
            console.warn("play_rtdn_voided_purchase", notification.voidedPurchaseNotification.orderId);
          }
          return ack({ ignored: "not_subscription" });
        }

        try {
          const [{ adminGetDoc }, { sha256Hex, getPlaySubscription, syncPlaySubscription, PlayConfigError }] =
            await Promise.all([import("@/lib/firebase-admin.server"), import("@/lib/google-play.server")]);
          let record = await adminGetDoc(`playPurchases/${await sha256Hex(sub.purchaseToken)}`);

          // After an upgrade/downgrade Play issues a new token that links back to the old one.
          if (!record?.uid) {
            const current = await getPlaySubscription(sub.purchaseToken);
            if (current.linkedPurchaseToken) {
              record = await adminGetDoc(`playPurchases/${await sha256Hex(current.linkedPurchaseToken)}`);
            }
          }
          if (!record?.uid) {
            // Not yet verified by the app; the app's verify call will credit it.
            return ack({ ignored: "unknown_token", notificationType: sub.notificationType });
          }

          try {
            // Every subscription (credits, Business, Companion, Learning, TruthGuard,
            // Life Mathis and Business add-ons) renews, expires and recovers here.
            const result = await syncPlaySubscription({
              uid: String(record.uid),
              productId: String(sub.subscriptionId || record.productId || ""),
              purchaseToken: sub.purchaseToken,
            });
            return ack({
              notificationType: sub.notificationType,
              state: result.state,
              creditsGranted: result.creditsGranted,
            });
          } catch (error: unknown) {
            if (error instanceof PlayConfigError) {
              // Not a product sold through the app; retrying can never succeed.
              console.warn("play_rtdn_unconfigured_product", error.message);
              return ack({ ignored: "unconfigured_product", notificationType: sub.notificationType });
            }
            throw error;
          }
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          if (/google_play_http_(404|410)/.test(message)) {
            // Purchase no longer exists or expired too long ago to query; nothing left to sync.
            return ack({ ignored: "purchase_gone", notificationType: sub.notificationType });
          }
          console.error("play_rtdn_failed", message);
          // Transient failure: a non-2xx makes Pub/Sub redeliver.
          return new Response("Retry", { status: 500 });
        }
      },
    },
  },
});
