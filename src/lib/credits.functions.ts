import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  try {
    return await admin.verifyIdToken(idToken);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("permission") || msg.includes("Unauthorized") || msg.includes("expire")) {
      throw new Error("Unauthorized: Please sign in again.");
    }
    throw e;
  }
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
    return credits.getBalance(user.uid);
  });

/** Claim the fixed one-time welcome balance for a newly-created Firebase account. */
export const claimWelcomeCredits = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const admin = await import("./firebase-admin.server");
    const createdAt = await admin.getAuthAccountCreatedAt(data.idToken);
    const credits = await import("./credits.server");
    return credits.ensureSignupBonus({
      uid: user.uid,
      email: user.email,
      createdAt,
    });
  });

export const getDailyChatUsage = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const credits = await import("./credits.server");
    return credits.getDailyChatUsage(user.uid);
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
    const pricing = await getPricing();
    const balance = await getBalance(user.uid);

    if (data.featureId === "video") {
      // Video generation is priced ONLY by the central video pricing config:
      // quality rate × exact duration in seconds.
      const { formatVideoDuration, VIDEO_QUALITY_TIER_LABEL } = await import("./video-pricing");
      const { getGenerationPricing } = await import("./system-config.server");
      const liveVideo = (await getGenerationPricing()).video;
      const seconds = Math.min(data.videoSeconds ?? 5, liveVideo.maxSeconds);
      const quality = "hd" as const;
      const rule = (await (await import("./token-pricing.server")).listGenerationRules())
        .find((row) => row.operation === "video.generate" && row.status === "active");
      if (!rule || !["second", "minute"].includes(rule.unit)) {
        throw new Error("Configure video.generate as a per-second or per-minute rule in Admin Live Credit Pricing.");
      }
      const perSecond = rule.unit === "second" ? rule.creditsPerUnit : rule.creditsPerUnit / 60;
      const units = rule.unit === "minute" ? seconds / 60 : seconds;
      const cost = Number((rule.credits + rule.creditsPerUnit * units).toFixed(7)) * data.quantity;
      return {
        featureId: "video",
        label: `AI Video Generation (${VIDEO_QUALITY_TIER_LABEL[quality]}, ${formatVideoDuration(seconds)} × ${perSecond} credits/sec)`,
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
  kind: z.enum(["fileUploads", "imageGenerations", "fileGenerations", "imageAnalysis", "homeworkHelp"]),
  count: z.number().int().min(1).max(20).optional(),
});

export const consumeDailyAllowance = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => dailyInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { enforceRateLimit } = await import("./guard.server");
    await enforceRateLimit("daily-allowance", user.uid, 60, 60_000);
    const credits = await import("./credits.server");
    const balance = await credits.getBalance(user.uid);
    if (balance.plan === "admin") return { allowed: true, used: 0, limit: Number.MAX_SAFE_INTEGER, paid: true };
    if (!["fileUploads", "imageGenerations", "fileGenerations"].includes(data.kind)) {
      const result = await credits.consumeDaily(user.uid, data.kind);
      if (!result.allowed) throw new Error("You’ve used your free allowance for today. It refreshes tomorrow.");
      return result;
    }
    const count = data.count ?? 1;
    const paidBalance = balance.permanent + balance.subscription;
    if (balance.daily >= 1) {
      if (data.kind === "fileUploads") {
        if (count > 1 && paidBalance <= 0) {
          throw new Error("Your daily free credit covers one file upload. Buy credits to upload more files.");
        }
        await credits.spendDailyFreeCredit({ uid: user.uid, feature: data.kind, note: "Daily free file upload" });
        if (count > 1) {
          const { chargeForGeneration } = await import("./token-pricing.server");
          const { credits: perUpload } = await chargeForGeneration("chat.background_upload");
          await credits.spendCredits({ uid: user.uid, feature: "chat.background_upload", credits: perUpload * (count - 1), type: "usage", note: "Additional file uploads" });
        }
      } else {
        await credits.spendDailyFreeCredit({
          uid: user.uid, feature: data.kind,
          note: data.kind === "imageGenerations" ? "Daily free image generation" : "Daily free file generation",
        });
      }
      return { allowed: true, used: 1, limit: 1, dailyFreeCredit: true };
    }
    if (paidBalance > 0) {
      if (data.kind === "fileUploads") {
        const { chargeForGeneration } = await import("./token-pricing.server");
        const { credits: perUpload } = await chargeForGeneration("chat.background_upload");
        await credits.spendCredits({ uid: user.uid, feature: "chat.background_upload", credits: perUpload * count, type: "usage", note: count === 1 ? "File upload" : "File uploads" });
      }
      return { allowed: true, used: 0, limit: Number.MAX_SAFE_INTEGER, paid: true };
    }
    await credits.spendDailyFreeCredit({
      uid: user.uid, feature: data.kind,
      note: data.kind === "fileUploads" ? "Daily free file upload" :
        data.kind === "imageGenerations" ? "Daily free image generation" : "Daily free file generation",
    });
    return { allowed: true, used: 1, limit: 1, dailyFreeCredit: true };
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
    const { QUALITY_ORDER } = await import("./camera-quality");
    const pricing = await credits.getPricing();
    const generation = await (await import("./system-config.server")).getGenerationPricing();
    if (!pricing.camera.enabled) throw new Error("Live Camera is temporarily disabled.");
    const policy = await credits.getCameraQualityPolicy();

    // The requested tier is clamped to the administrator ceiling on the server:
    // the browser may ask for 4K but can never grant itself 4K.
    const requested = QUALITY_ORDER.indexOf(data.quality);
    const quality =
      QUALITY_ORDER[
        Math.min(requested < 0 ? 0 : requested, QUALITY_ORDER.indexOf(policy.maxQuality))
      ] ?? "standard";

    const balance = await credits.getBalance(user.uid);
    const perSecond = generation.camera[quality];
    if (balance.total < perSecond) {
      throw new Error("You need credits to start Live Camera. Visit the Credit Store to top up.");
    }

    const sessionId = await credits.startCameraSession(user.uid, quality);
    return {
      sessionId,
      quality,
      perSecond,
      balance,
      maxSessionMinutes: pricing.camera.maxSessionMinutes,
      policy,
      rates: generation.camera,
    };
  });

const sessionTick = z.object({
  idToken: z.string().min(20),
  sessionId: z.string().trim().min(4).max(80),
  seconds: z.number().int().min(1).max(120),
  end: z.boolean().default(false),
});

/**
 * Charges the elapsed seconds of an active Live Camera session.
 *
 * The quality — and therefore the rate — is read from the session document,
 * never from the request, and billable seconds are clamped to the wall-clock
 * time that actually passed since the previous tick, so a tampered or replayed
 * request can never inflate a charge.
 */
export const tickLiveCameraSession = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => sessionTick.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { enforceRateLimit } = await import("./guard.server");
    await enforceRateLimit("camera-session-tick", user.uid, 120, 60_000);
    const credits = await import("./credits.server");
    const { timedCost, normaliseQuality } = await import("./quality-pricing");
    const generation = await (await import("./system-config.server")).getGenerationPricing();

    const session = await credits.getCameraSession(data.sessionId);
    if (!session) throw new Error("That camera session no longer exists.");
    if (session.uid !== user.uid) throw new Error("That camera session belongs to another user.");

    const quality = normaliseQuality(session.quality);
    const perSecond = generation.camera[quality];

    const since = Date.parse(session.lastTickAt ?? session.startedAt);
    const elapsed = Number.isFinite(since)
      ? Math.max(1, Math.round((Date.now() - since) / 1000) + 2)
      : data.seconds;
    const seconds = Math.max(1, Math.min(data.seconds, elapsed));
    const cost = timedCost(perSecond, seconds);

    const current = await credits.getBalance(user.uid);
    const charge = Math.min(cost, current.total);
    let balance = current;
    if (charge > 0) {
      balance = await credits.spendCredits({
        uid: user.uid,
        feature: "live-camera",
        credits: charge,
        type: "usage",
        note: `Live Camera ${seconds}s @ ${perSecond}/s (${quality})`,
        reason: "Live Camera per-second usage",
        metadata: { sessionId: data.sessionId, quality, seconds },
      });
    }

    await credits.addCameraSessionUsage(data.sessionId, {
      seconds,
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

    return { balance, charged: charge, perSecond, quality, exhausted: balance.total <= 0 };
  });

/* -------------------------------------------------------------------------- */
/* Smart Camera: adaptive quality, always with the user's permission            */
/* -------------------------------------------------------------------------- */

const qualityChange = z.object({
  idToken: z.string().min(20),
  sessionId: z.string().trim().min(4).max(80),
  quality: z.enum(["standard", "hd", "2k", "4k"]),
  /** Capture height the device actually delivered, for verification. */
  achievedHeight: z.number().int().min(0).max(8000).default(0),
});

/**
 * Applies an authorised Live Camera quality change. The user has already agreed
 * in conversation; this call re-checks the administrator ceiling and that the
 * account can still afford the higher rate, then makes the new rate
 * authoritative for every further tick of that session.
 */
export const setLiveCameraQuality = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => qualityChange.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { enforceRateLimit } = await import("./guard.server");
    await enforceRateLimit("camera-quality", user.uid, 30, 60_000);
    const credits = await import("./credits.server");
    const { QUALITY_ORDER, qualityFromHeight } = await import("./camera-quality");
    const generation = await (await import("./system-config.server")).getGenerationPricing();
    const policy = await credits.getCameraQualityPolicy();

    const session = await credits.getCameraSession(data.sessionId);
    if (!session) throw new Error("That camera session no longer exists.");
    if (session.uid !== user.uid) throw new Error("That camera session belongs to another user.");

    let index = Math.min(
      QUALITY_ORDER.indexOf(data.quality),
      QUALITY_ORDER.indexOf(policy.maxQuality),
    );
    if (data.achievedHeight > 0) {
      index = Math.min(index, QUALITY_ORDER.indexOf(qualityFromHeight(data.achievedHeight)));
    }
    const quality = QUALITY_ORDER[Math.max(0, index)] ?? "standard";
    const perSecond = generation.camera[quality];

    const balance = await credits.getBalance(user.uid);
    if (balance.total < perSecond) {
      throw new Error(
        `You need more credits to run the camera at that quality.`,
      );
    }

    await credits.setCameraSessionQuality(data.sessionId, quality);
    return {
      quality,
      perSecond,
      balance,
      secondsAffordable: Math.floor(balance.total / Math.max(0.01, perSecond)),
    };
  });

/** Live Smart Camera policy and per-quality rates for the camera screen. */
export const getCameraQualitySettings = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireUser(data.idToken);
    const credits = await import("./credits.server");
    const [pricing, generation] = await Promise.all([
      credits.getPricing(),
      (await import("./system-config.server")).getGenerationPricing(),
    ]);
    return {
      policy: await credits.getCameraQualityPolicy(),
      rates: generation.camera,
      maxSessionMinutes: pricing.camera.maxSessionMinutes,
    };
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
    // The plan's stated allowance is exactly what the account receives — no
    // bonus credits are ever added on top of a purchase.
    const totalCredits = plan.credits;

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

/* -------------------------------------------------------------------------- */
/* User-visible receipts                                                       */
/* -------------------------------------------------------------------------- */

/** BQ engine names. Provider identities are never exposed to users. */
function engineLabel(model: string): string {
  const id = (model ?? "").toLowerCase();
  if (id.includes("sol")) return "BQ Sol (maximum)";
  if (id.includes("terra")) return "BQ Terra (advanced)";
  if (id.includes("luna")) return "BQ Luna (standard)";
  if (!id || id === "unknown") return "BQ Engine";
  return "BQ Engine";
}

const FEATURE_LABELS: Record<string, string> = {
  chat: "AI chat",
  camera: "Live camera",
  video: "Video generation",
  image: "Image generation",
  music: "Music generation",
  translate: "Translation",
  learning: "Learning",
  studio: "AI Studio",
};

/**
 * The user's own usage receipts: credits charged per generation with the token
 * counts and BQ engine behind each charge. No provider names, no stack traces,
 * no internal error text.
 */
export const getMyReceipts = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), limit: z.number().int().min(1).max(200).optional() })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const credits = await import("./credits.server");
    const [rows, balance] = await Promise.all([
      credits.listProviderUsage(user.uid, data.limit ?? 100),
      credits.getBalance(user.uid),
    ]);
    const receipts = rows.map((row) => ({
      id: row.id,
      receiptNo: `BQ-${(row.requestId || row.id)
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 10)
        .toUpperCase()}`,
      createdAt: row.createdAt,
      feature: FEATURE_LABELS[row.feature] ?? "AI request",
      engine: engineLabel(row.model),
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      cachedInputTokens: row.cachedInputTokens,
      totalTokens: row.inputTokens + row.outputTokens,
      creditsCharged: row.creditsCharged,
      balanceAfter: row.creditsAfter,
      kind: row.adminBypass
        ? ("included" as const)
        : row.freeRequest
          ? ("free" as const)
          : row.status === "failed"
            ? ("refunded" as const)
            : ("charged" as const),
    }));
    return {
      balance,
      receipts,
      totals: {
        requests: receipts.length,
        credits: receipts.reduce((sum, r) => sum + r.creditsCharged, 0),
        inputTokens: receipts.reduce((sum, r) => sum + r.inputTokens, 0),
        outputTokens: receipts.reduce((sum, r) => sum + r.outputTokens, 0),
        freeRequests: receipts.filter((r) => r.kind === "free").length,
      },
    };
  });
