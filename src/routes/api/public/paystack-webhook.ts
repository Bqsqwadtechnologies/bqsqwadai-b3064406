import { createFileRoute } from "@tanstack/react-router";

const FULFIL_EVENTS = new Set(["charge.success", "paymentrequest.success"]);

/**
 * Paystack webhook. Public by necessity — every request is authenticated with
 * an HMAC-SHA512 signature over the raw body before anything is processed.
 */
export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: {
    handlers: {
      GET: async () =>
        new Response("Paystack webhook endpoint. POST only.", {
          status: 405,
          headers: { Allow: "POST" },
        }),
      POST: async ({ request }) => {
        const raw = await request.text();
        const paystack = await import("@/lib/paystack.server");

        if (!paystack.paystackConfigured()) {
          return new Response("Payments not configured", { status: 503 });
        }
        const valid = await paystack.verifyWebhookSignature(
          raw,
          request.headers.get("x-paystack-signature"),
        );
        if (!valid) {
          const { logError } = await import("@/lib/analytics.server");
          await logError({
            source: "paystack.webhook",
            message: `Rejected webhook with invalid signature from ${
              request.headers.get("cf-connecting-ip") ??
              request.headers.get("x-forwarded-for") ??
              "unknown ip"
            } (${raw.length} bytes)`,
          }).catch(() => undefined);
          const { recordSecurityEvent } = await import("@/lib/monitoring.server");
          await recordSecurityEvent({
            kind: "payments.suspicious",
            subject: request.headers.get("cf-connecting-ip") ?? "unknown ip",
            detail: "A payment webhook arrived with an invalid signature and was rejected.",
            ip: request.headers.get("cf-connecting-ip"),
          }).catch(() => undefined);
          return new Response("Invalid signature", { status: 401 });
        }

        let event: { event?: string; data?: { reference?: string; status?: string } };
        try {
          event = JSON.parse(raw);
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        const reference = event.data?.reference;
        if (!event.event || !FULFIL_EVENTS.has(event.event) || !reference) {
          return new Response("ignored", { status: 200 });
        }

        try {
          const credits = await import("@/lib/credits.server");
          const purchase = await credits.getPurchase(reference);
          if (!purchase) return new Response("unknown order", { status: 200 });
          if (purchase.fulfilledAt) return new Response("already fulfilled", { status: 200 });

          // Re-verify with Paystack directly — never trust the payload alone.
          const verified = await paystack.verifyTransaction(reference);
          if (verified.status !== "success") return new Response("not paid", { status: 200 });
          if (verified.currency.toUpperCase() !== purchase.currency.toUpperCase()) {
            await credits.setPurchaseStatus(reference, "failed");
            return new Response("currency mismatch", { status: 200 });
          }
          if (paystack.fromSubunits(verified.amount) + 0.01 < purchase.amount) {
            await credits.setPurchaseStatus(reference, "failed");
            return new Response("amount mismatch", { status: 200 });
          }

          await credits.fulfilPurchase(reference, { note: `Paystack webhook · ${reference}` });
          const { rewardFirstPayment } = await import("@/lib/referrals.server");
          await rewardFirstPayment(purchase.uid).catch(() => undefined);
        } catch (error) {
          console.error("paystack webhook failed", error);
          const { recordIncident } = await import("@/lib/monitoring.server");
          await recordIncident({
            source: "payments",
            severity: "critical",
            message: error instanceof Error ? error.message : "Paystack webhook failed",
            context: { reference },
          }).catch(() => undefined);
          return new Response("retry", { status: 500 });
        }

        return new Response("ok", { status: 200 });
      },
    },
  },
});
