import { createFileRoute } from "@tanstack/react-router";

const FULFIL_EVENTS = new Set(["charge.success", "paymentrequest.success"]);

type PaystackEvent = {
  event?: string;
  data?: {
    reference?: string;
    status?: string;
    amount?: number;
    currency?: string;
    channel?: string;
    subscription_code?: string;
    email_token?: string;
    next_payment_date?: string | null;
    plan?: { plan_code?: string } | string | null;
    customer?: { email?: string };
    metadata?: Record<string, unknown> | string;
    subscription?: { subscription_code?: string; plan?: { plan_code?: string } };
    transaction?: { reference?: string };
  };
};

function planCodeOf(event: PaystackEvent): string | undefined {
  const plan = event.data?.plan;
  if (typeof plan === "string") return plan || undefined;
  if (plan && typeof plan === "object" && plan.plan_code) return plan.plan_code;
  return event.data?.subscription?.plan?.plan_code;
}

function subscriptionCodeOf(event: PaystackEvent): string | undefined {
  return event.data?.subscription_code || event.data?.subscription?.subscription_code || undefined;
}

function metadataOf(event: PaystackEvent): Record<string, unknown> {
  const meta = event.data?.metadata;
  if (typeof meta === "string") {
    try {
      const parsed = JSON.parse(meta);
      return typeof parsed === "object" && parsed ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return meta ?? {};
}

/**
 * Paystack webhook. Public by necessity — every request is authenticated with
 * an HMAC-SHA512 signature over the raw body before anything is processed.
 *
 * Handles both flows:
 *  - recurring subscriptions (plan-code driven) via subscriptions.server
 *  - legacy one-off orders via the purchases ledger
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

        let event: PaystackEvent;
        try {
          event = JSON.parse(raw) as PaystackEvent;
        } catch {
          return new Response("Bad payload", { status: 400 });
        }

        const name = event.event ?? "";
        const subs = await import("@/lib/subscriptions.server");

        /* ---------------- Subscription lifecycle events ---------------- */
        try {
          if (name === "subscription.create") {
            const code = subscriptionCodeOf(event);
            if (!code) return new Response("ignored", { status: 200 });
            await subs.handleSubscriptionCreate({
              subscriptionCode: code,
              emailToken: event.data?.email_token,
              planCode: planCodeOf(event),
              email: event.data?.customer?.email,
              nextPaymentDate: event.data?.next_payment_date ?? null,
              metadata: metadataOf(event),
            });
            return new Response("ok", { status: 200 });
          }

          if (name === "subscription.disable" || name === "subscription.not_renew") {
            const code = subscriptionCodeOf(event);
            if (!code) return new Response("ignored", { status: 200 });
            await subs.handleSubscriptionDisable({
              subscriptionCode: code,
              planCode: planCodeOf(event),
              email: event.data?.customer?.email,
              status: event.data?.status,
            });
            return new Response("ok", { status: 200 });
          }

          if (name === "invoice.payment_failed") {
            await subs.handleInvoiceFailed({
              subscriptionCode: subscriptionCodeOf(event),
              planCode: planCodeOf(event),
              email: event.data?.customer?.email,
              reference: event.data?.transaction?.reference ?? event.data?.reference,
            });
            return new Response("ok", { status: 200 });
          }

          // invoice.create / invoice.update are informational: the money itself
          // always arrives as charge.success, which is where credits are granted.
          if (name === "invoice.create" || name === "invoice.update") {
            return new Response("ok", { status: 200 });
          }
        } catch (error) {
          console.error("paystack subscription webhook failed");
          return new Response("retry", { status: 500 });
        }

        const reference = event.data?.reference;
        if (!name || !FULFIL_EVENTS.has(name) || !reference) {
          return new Response("ignored", { status: 200 });
        }
        if (event.data?.status && event.data.status !== "success") {
          return new Response("not paid", { status: 200 });
        }

        /* ---------------- Studio pay-as-you-go deposits ---------------- */
        if (reference.startsWith("BQPAYG-")) {
          try {
            const payg = await import("@/lib/studio-payg.server");
            const r = await payg.fulfilDeposit(reference);
            return new Response(r.status, { status: 200 });
          } catch (error) {
            console.error("studio deposit webhook failed", error);
            return new Response("retry", { status: 500 });
          }
        }

        /* ---------------- One-time anti-abuse card verification ---------------- */
        if (reference.startsWith("BQVERIFY_")) {
          try {
            const { adminGetDoc, adminSetDoc } = await import("@/lib/firebase-admin.server");
            const existingVerification = await adminGetDoc(`cardVerifications/${reference}`);
            if (!existingVerification) return new Response("unknown verification", { status: 200 });
            if (existingVerification.status === "completed") return new Response("already verified", { status: 200 });

            const verified = await paystack.verifyTransaction(reference);
            if (verified.status !== "success") return new Response("not paid", { status: 200 });

            const auth = verified.authorization;
            const signature = auth?.signature;
            const last4 = auth?.last4 || "";
            const cardType = auth?.card_type || "";
            const cardSignature =
              signature ||
              (last4 ? `card_${cardType.toLowerCase().replace(/[^a-z0-9]/g, "")}_${last4}` : `card_ref_${reference}`);

            const uid = String(existingVerification.uid || "");
            const existingCard = await adminGetDoc(`verifiedPaymentCards/${cardSignature}`);
            if (existingCard && existingCard.uid !== uid) {
              await adminSetDoc(`cardVerifications/${reference}`, {
                ...existingVerification,
                status: "rejected_duplicate_card",
                cardSignature,
                duplicateOfUid: existingCard.uid,
                rejectedAt: new Date().toISOString(),
              });
              return new Response("duplicate card", { status: 200 });
            }

            const now = new Date().toISOString();
            await Promise.all([
              adminSetDoc(`verifiedPaymentCards/${cardSignature}`, {
                uid,
                cardSignature,
                last4,
                cardType,
                reference,
                verifiedAt: now,
              }),
              adminSetDoc(`users/${uid}`, {
                cardVerified: true,
                cardVerifiedAt: now,
                verifiedCardSignature: cardSignature,
                verifiedCardLast4: last4,
                verifiedCardBrand: cardType,
                updatedAt: now,
              }),
              adminSetDoc(`cardVerifications/${reference}`, {
                ...existingVerification,
                status: "completed",
                cardSignature,
                last4,
                cardType,
                verifiedAt: now,
              }),
            ]);
            if (auth?.authorization_code) {
              const { savePaymentMethod, activateCompanionFreePlan } = await import("@/lib/billing.server");
              await savePaymentMethod(uid, {
                authorizationCode: auth.authorization_code,
                brand: cardType,
                last4,
                email: String(existingVerification.email || ""),
              });
              await activateCompanionFreePlan(uid, String(existingVerification.email || `${uid}@bqsqwad.ai`));
            } else {
              const { activateCompanionFreePlan } = await import("@/lib/billing.server");
              await activateCompanionFreePlan(uid, String(existingVerification.email || `${uid}@bqsqwad.ai`));
            }
            return new Response("verified", { status: 200 });
          } catch (error) {
            console.error("paystack verification webhook failed", error);
            return new Response("retry", { status: 500 });
          }
        }

        /* ---------------- Team credit pack orders (BQT...) ---------------- */
        const meta = metadataOf(event);
        const targetRef = reference.startsWith("BQT")
          ? reference
          : String(meta["orderReference"] || meta["reference"] || "");
        if (targetRef.startsWith("BQT") || meta["kind"] === "team_credits") {
          try {
            const { fulfilTeamCreditOrder } = await import("@/lib/teams.server");
            const result = await fulfilTeamCreditOrder(targetRef || reference);
            return new Response(result.status, { status: 200 });
          } catch (error) {
            console.error("team credit webhook fulfillment failed", error);
            return new Response("retry", { status: 500 });
          }
        }

        /* ---------------- Recurring plan payment (first + renewals) ---------------- */
        try {
          const metadata = metadataOf(event);
          const recurringOrder = reference.startsWith("BQSUB-");
          if (recurringOrder || planCodeOf(event) || metadata["recurring"] === true) {
            // Re-verify with Paystack directly — never trust the payload amount.
            const verified = await paystack.verifyTransaction(reference);
            if (verified.status !== "success") return new Response("not paid", { status: 200 });
            const result = await subs.handleRecurringCharge({
              reference,
              amountKobo: verified.amount,
              currency: verified.currency,
              planCode: planCodeOf(event),
              subscriptionCode: subscriptionCodeOf(event),
              email: verified.customer?.email ?? event.data?.customer?.email,
              metadata,
              ...(verified.channel ? { channel: verified.channel } : {}),
              ...(verified.authorization ? { authorization: verified.authorization } : {}),
            });
            if (result.handled) return new Response("ok", { status: 200 });
            if (recurringOrder) {
              return new Response(result.reason ?? "ignored", { status: 200 });
            }
            // Not one of ours — fall through to the legacy order path.
          }
        } catch (error) {
          console.error("paystack recurring charge failed", error);
          const { recordIncident } = await import("@/lib/monitoring.server");
          await recordIncident({
            source: "payments",
            severity: "critical",
            message: error instanceof Error ? error.message : "Recurring charge handling failed",
            context: { reference },
          }).catch(() => undefined);
          return new Response("retry", { status: 500 });
        }

        /* ---------------- Legacy one-off order path ---------------- */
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
          const { recordSubscribedReferral } = await import("@/lib/referral-program.server");
          await recordSubscribedReferral({
            inviteeUid: purchase.uid,
            planId: purchase.planId,
            reference,
          }).catch(() => undefined);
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
