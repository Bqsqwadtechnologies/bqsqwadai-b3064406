import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

/** Public pricing catalogue — safe for anonymous visitors (store page). */
export const getPublicPricing = createServerFn({ method: "GET" }).handler(async () => {
  const { getPricing } = await import("./credits.server");
  const { DEFAULT_PRICING } = await import("./pricing");
  try {
    return await getPricing();
  } catch {
    return DEFAULT_PRICING;
  }
});

/** Everything the signed-in user needs: balance, limits, pricing, history. */
export const getCreditState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const credits = await import("./credits.server");
    // Idempotent — grants the universal 20-credit welcome bonus exactly once.
    await credits.ensureSignupBonus(user.uid);
    const [pricing, balance, daily, transactions, purchases] = await Promise.all([
      credits.getPricing(),
      credits.getBalance(user.uid),
      credits.getDailyUsage(user.uid),
      credits.listUserTransactions(user.uid, 60),
      credits.listPurchases(user.uid, 40),
    ]);
    return { pricing, balance, daily, transactions, purchases };
  });

export const getMyBalance = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const credits = await import("./credits.server");
    // Idempotent — grants the universal 20-credit welcome bonus exactly once.
    await credits.ensureSignupBonus(user.uid);
    return credits.getBalance(user.uid);
  });

/* -------------------------------------------------------------------------- */
/* Quotes and spending                                                         */
/* -------------------------------------------------------------------------- */

const quoteInput = z.object({
  idToken: z.string().min(20),
  featureId: z.string().trim().min(1).max(60),
  videoTier: z.enum(["basic", "standard", "professional", "business"]).optional(),
  videoSeconds: z.number().int().min(1).max(600).optional(),
  quantity: z.number().int().min(1).max(50).default(1),
});

/** Cost preview shown to the user BEFORE any credits are deducted. */
export const quoteFeature = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => quoteInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { getPricing, getBalance } = await import("./credits.server");
    const { featureCost } = await import("./pricing");
    const { MAX_VIDEO_SECONDS } = await import("./video-models");
    const pricing = await getPricing();
    const balance = await getBalance(user.uid);

    if (data.featureId === "video") {
      // Video generation is priced ONLY by the central video-model registry.
      const { getActiveVideoModel } = await import("./video-catalog.server");
      const { videoCreditCost } = await import("./video-models");
      const model = await getActiveVideoModel(null);
      const seconds = Math.min(data.videoSeconds ?? model.durations[0] ?? 5, MAX_VIDEO_SECONDS);
      const cost = videoCreditCost(model, seconds) * data.quantity;
      return {
        featureId: "video",
        label: `AI Video Generation (${model.displayName}, ${seconds}s)`,
        cost,
        enabled: true,
        balance,
        affordable: balance.total >= cost,
      };
    }

    const feature = featureCost(pricing, data.featureId);
    if (!feature) throw new Error("Unknown feature.");
    const cost = feature.credits * data.quantity;
    return {
      featureId: feature.id,
      label: feature.label,
      cost,
      enabled: feature.enabled,
      balance,
      affordable: balance.total >= cost,
    };
  });

/* -------------------------------------------------------------------------- */
/* Free daily allowances                                                       */
/* -------------------------------------------------------------------------- */

const dailyInput = z.object({
  idToken: z.string().min(20),
  kind: z.enum(["fileUploads", "imageAnalysis", "homeworkHelp"]),
});

export const consumeDailyAllowance = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => dailyInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { enforceRateLimit } = await import("./guard.server");
    await enforceRateLimit("daily-allowance", user.uid, 60, 60_000);
    const { consumeDaily } = await import("./credits.server");
    return consumeDaily(user.uid, data.kind);
  });

/* -------------------------------------------------------------------------- */
/* Live camera session billing (per second)                                    */
/* -------------------------------------------------------------------------- */

const sessionStart = z.object({
  idToken: z.string().min(20),
  quality: z.enum(["standard", "hd", "2k", "4k"]).default("standard"),
});

export const startLiveCameraSession = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => sessionStart.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { enforceRateLimit } = await import("./guard.server");
    await enforceRateLimit("camera-session-start", user.uid, 20, 60_000);
    const credits = await import("./credits.server");
    const { cameraRate } = await import("./quality-pricing");
    const pricing = await credits.getPricing();
    if (!pricing.camera.enabled) throw new Error("Live Camera is temporarily disabled.");

    const balance = await credits.getBalance(user.uid);
    const perSecond = cameraRate(pricing.quality, data.quality);
    if (balance.total < Math.ceil(perSecond)) {
      throw new Error("You need credits to start Live Camera. Visit the Credit Store to top up.");
    }

    const sessionId = await credits.startCameraSession(user.uid, data.quality);
    return {
      sessionId,
      perSecond,
      balance,
      maxSessionMinutes: pricing.camera.maxSessionMinutes,
    };
  });

const sessionTick = z.object({
  idToken: z.string().min(20),
  sessionId: z.string().trim().min(4).max(80),
  seconds: z.number().int().min(1).max(120),
  quality: z.enum(["standard", "hd", "2k", "4k"]).default("standard"),
  end: z.boolean().default(false),
});

/**
 * Charges the elapsed seconds of an active Live Camera session.
 * Called on a short interval by the client; deduction is paused automatically
 * because a paused client simply stops ticking.
 */
export const tickLiveCameraSession = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => sessionTick.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { enforceRateLimit } = await import("./guard.server");
    await enforceRateLimit("camera-session-tick", user.uid, 120, 60_000);
    const credits = await import("./credits.server");
    const { cameraRate, timedCost } = await import("./quality-pricing");
    const pricing = await credits.getPricing();
    const perSecond = cameraRate(pricing.quality, data.quality);
    const cost = timedCost(perSecond, data.seconds);

    const current = await credits.getBalance(user.uid);
    const charge = Math.min(cost, current.total);
    let balance = current;
    if (charge > 0) {
      balance = await credits.spendCredits({
        uid: user.uid,
        feature: "live-camera",
        credits: charge,
        note: `Live Camera ${data.seconds}s @ ${perSecond}/s (${data.quality})`,
      });
    }

    await credits.updateCameraSession(data.sessionId, {
      seconds: data.seconds,
      creditsSpent: charge,
      ended: data.end,
    });

    const { logUsage } = await import("./analytics.server");
    await logUsage({
      uid: user.uid,
      feature: "live-camera-time",
      model: "session",
      inputTokens: 0,
    });

    return { balance, charged: charge, perSecond, exhausted: balance.total <= 0 };
  });

/* -------------------------------------------------------------------------- */
/* Purchases                                                                   */
/* -------------------------------------------------------------------------- */

const purchaseInput = z.object({
  idToken: z.string().min(20),
  kind: z.enum(["package", "subscription"]),
  planId: z.string().trim().min(1).max(60),
  promoCode: z.string().trim().max(40).optional(),
  provider: z.enum(["paystack", "flutterwave", "stripe"]).default("stripe"),
});

/**
 * Creates a purchase intent. Real card capture requires the payment provider
 * keys (Paystack / Flutterwave / Stripe); until those are configured the
 * intent is stored as `pending` and can be completed by the administrator.
 */
export const createPurchaseIntent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => purchaseInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { enforceRateLimit } = await import("./guard.server");
    await enforceRateLimit("purchase-intent", user.uid, 10, 60_000);
    const credits = await import("./credits.server");
    const pricing = await credits.getPricing();

    const plan =
      data.kind === "package"
        ? pricing.packages.find((p) => p.id === data.planId && p.enabled)
        : pricing.subscriptions.find((p) => p.id === data.planId && p.enabled);
    if (!plan) throw new Error("That plan is not available.");

    const promo = data.promoCode
      ? pricing.promotions.find(
          (p) =>
            p.enabled &&
            p.code.toLowerCase() === data.promoCode!.toLowerCase() &&
            (!p.expiresAt || new Date(p.expiresAt).getTime() > Date.now()),
        )
      : undefined;
    if (data.promoCode && !promo) throw new Error("That promo code is not valid.");

    const discount = promo ? Math.min(100, Math.max(0, promo.discountPercent)) : 0;
    const amount = Number((plan.price * (1 - discount / 100)).toFixed(2));
    const baseCredits =
      data.kind === "package"
        ? plan.credits + ("bonus" in plan ? Number(plan.bonus) || 0 : 0)
        : plan.credits;
    const totalCredits = baseCredits + (promo?.bonusCredits ?? 0);

    const receiptNo = `BQ-${Date.now().toString(36).toUpperCase()}`;
    const purchaseId = await credits.recordPurchase({
      uid: user.uid,
      email: user.email ?? "",
      kind: data.kind,
      planId: plan.id,
      planName:
        data.kind === "package"
          ? (plan as { name: string }).name
          : `${plan.credits} credits · ${(plan as { period: string }).period}`,
      credits: totalCredits,
      amount,
      currency: pricing.currency,
      status: "pending",
      provider: data.provider,
      promoCode: promo?.code,
      receiptNo,
    });

    return {
      purchaseId,
      receiptNo,
      amount,
      currency: pricing.currency,
      credits: totalCredits,
      discount,
      status: "pending" as const,
      checkoutUrl: null as string | null,
      message:
        "Your order is reserved. Card checkout activates as soon as a payment provider (Paystack, Flutterwave or Stripe) is connected — your administrator can approve this order in the meantime.",
    };
  });

export const listMyPurchases = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { listPurchases } = await import("./credits.server");
    return listPurchases(user.uid, 50);
  });
