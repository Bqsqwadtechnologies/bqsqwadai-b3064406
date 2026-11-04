import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { CameraSession, LedgerEntry, PurchaseRecord } from "./credits.server";
import type { PricingConfig } from "./pricing";

const tokenOnly = z.object({ idToken: z.string().min(20) });

/** Detailed AI metering feed: user, model, tokens, cost and credit movement. */
export const adminAiUsageLog = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), limit: z.number().int().min(1).max(500).optional() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "audit.read");
    const { listAllProviderUsage } = await import("./credits.server");
    const rows = await listAllProviderUsage(data.limit ?? 200);
    return {
      rows,
      totals: {
        requests: rows.length,
        credits: rows.reduce((sum, r) => sum + r.creditsCharged, 0),
        inputTokens: rows.reduce((sum, r) => sum + r.inputTokens, 0),
        outputTokens: rows.reduce((sum, r) => sum + r.outputTokens, 0),
        apiCostUsd: rows.reduce((sum, r) => sum + r.estimatedApiCostUsd, 0),
        freeRequests: rows.filter((r) => r.freeRequest).length,
      },
    };
  });

async function requireAdmin(idToken: string, action?: any) {
  const guard = await import("./learning-guard.server");
  const access = await import("./admin-access.server");
  const ip = await guard.callerIp();
  const identity = await access.requirePermission(idToken, action || "billing.read", ip);
  const admin = await import("./firebase-admin.server");
  return { ...identity, admin };
}

/** Full credit/economy console payload. */
export const getCreditAdminState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(
    async ({ data }): Promise<{
      pricing: PricingConfig;
      dailyFreeCredits: { enabled: boolean; credits: number; timeZone: string; renewalTime: string };
      transactions: LedgerEntry[];
      purchases: PurchaseRecord[];
      testMode: { enabled: boolean; updatedAt: string | null; updatedBy: string | null };
      providerCosts: { id: string; uid: string; feature: string; creditsWaived: number; testMode: boolean; note?: string; createdAt: string }[];
      totals: {
        revenue: number;
        creditsSold: number;
        creditsSpent: number;
        pendingOrders: number;
        currency: string;
      };
      spendByFeature: { feature: string; credits: number }[];
      camera: {
        sessions: number;
        seconds: number;
        credits: number;
        averageSeconds: number;
        recent: CameraSession[];
      };
    }> => {
      await requireAdmin(data.idToken, "billing.read");
    const credits = await import("./credits.server");
    const firebaseAdmin = await import("./firebase-admin.server");
    const [pricing, transactions, purchases, sessions, dailyConfig] = await Promise.all([
      credits.getPricing(true),
      credits.listAllTransactions(400),
      credits.listPurchases(undefined, 200),
      credits.listCameraSessions(200),
      firebaseAdmin.adminGetDoc("adminAdvancedOptions/daily_free_credits_config"),
    ]);

    const typedTransactions = transactions as LedgerEntry[];
    const typedPurchases = purchases as PurchaseRecord[];
    const typedSessions = sessions as CameraSession[];

    const completed = typedPurchases.filter((p: PurchaseRecord) => p.status === "completed");
    const revenue = completed.reduce((sum: number, p: PurchaseRecord) => sum + p.amount, 0);
    const creditsSold = completed.reduce((sum: number, p: PurchaseRecord) => sum + p.credits, 0);
    const creditsSpent = typedTransactions
      .filter((t: LedgerEntry) => t.credits < 0)
      .reduce((sum: number, t: LedgerEntry) => sum + Math.abs(t.credits), 0);

    const spendByFeature: Record<string, number> = {};
    for (const t of typedTransactions) {
      if (t.credits >= 0) continue;
      spendByFeature[t.feature] = (spendByFeature[t.feature] ?? 0) + Math.abs(t.credits);
    }

    const cameraSeconds = typedSessions.reduce((s: number, x: CameraSession) => s + x.seconds, 0);
    const cameraCredits = typedSessions.reduce((s: number, x: CameraSession) => s + x.creditsSpent, 0);
    const [testMode, providerCosts] = await Promise.all([
      credits.getAdminTestMode(),
      credits.listProviderCosts(60),
    ]);

    return {
      pricing,
      dailyFreeCredits: {
        enabled: dailyConfig == null ? true : dailyConfig.enabled === true,
        credits: Number.isFinite(Number(dailyConfig?.credits)) ? Math.min(1, Math.max(0, Number(dailyConfig?.credits))) : 1,
        timeZone: String(dailyConfig?.timeZone || "Africa/Lagos"),
        renewalTime: String(dailyConfig?.renewalTime || "00:00"),
      },
      transactions: typedTransactions.slice(0, 100),
      purchases: typedPurchases.slice(0, 100),
      testMode,
      providerCosts,
      totals: {
        revenue,
        creditsSold,
        creditsSpent,
        pendingOrders: typedPurchases.filter((p: PurchaseRecord) => p.status === "pending").length,
        currency: pricing.currency,
      },
      spendByFeature: Object.entries(spendByFeature)
        .map(([feature, credits]) => ({ feature, credits }))
        .sort((a, b) => b.credits - a.credits),
      camera: {
        sessions: typedSessions.length,
        seconds: cameraSeconds,
        credits: cameraCredits,
        averageSeconds: typedSessions.length ? Math.round(cameraSeconds / typedSessions.length) : 0,
        recent: typedSessions.slice(0, 20),
      },
    };
  });

/** Save the shared daily free-credit allowance; only billing administrators may change it. */
export const saveDailyFreeCreditsConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: z.string().min(20),
    enabled: z.boolean(),
    credits: z.number().finite().min(0).max(1),
    timeZone: z.string().trim().min(1).max(80),
    renewalTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  }).parse(data))
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "billing.manage");
    const firebaseAdmin = await import("./firebase-admin.server");
    const config = {
      enabled: data.enabled,
      credits: Math.min(1, data.credits),
      timeZone: data.timeZone,
      renewalTime: data.renewalTime,
      updatedAt: new Date().toISOString(),
      updatedBy: actor.uid,
    };
    await firebaseAdmin.adminSetDoc("adminAdvancedOptions/daily_free_credits_config", config as never);
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: actor.uid,
      actorEmail: actor.email ?? null,
      action: "admin.daily_free_credits_update",
      target: "adminAdvancedOptions/daily_free_credits_config",
      metadata: { enabled: config.enabled, credits: config.credits, timeZone: config.timeZone, renewalTime: config.renewalTime },
    });
    return config;
  });

/** Replace the whole pricing document (features, video, packages, promos...). */
export const savePricingConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), pricing: z.record(z.string(), z.unknown()) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "pricing.manage");
    const { savePricing, getPricing } = await import("./credits.server");
    const current = await getPricing(true);
    const { DEFAULT_PRICING } = await import("./pricing");
    const merged = { ...DEFAULT_PRICING, ...current, ...(data.pricing as object), updatedAt: new Date().toISOString() } as typeof DEFAULT_PRICING;
    const featureRows = Array.isArray(merged.features) ? [...merged.features] : [];
    if (!featureRows.some((feature) => feature.id === "team-member-message")) {
      featureRows.push({ id: "team-member-message", label: "Team member-to-member message", credits: 0, enabled: true, category: "assistant", unit: "per message" });
    }
    merged.features = featureRows;
    await savePricing(merged as typeof DEFAULT_PRICING);
    const teamMessageFeature = Array.isArray((merged as any).features)
      ? (merged as any).features.find((feature: any) => feature?.id === "team-member-message")
      : null;
    if (teamMessageFeature && Number.isFinite(Number(teamMessageFeature.credits)) && Number(teamMessageFeature.credits) >= 0) {
      const firebaseAdmin = await import("./firebase-admin.server");
      await firebaseAdmin.adminSetDoc("adminAdvancedOptions/capability_team_member_message", {
        name: "team_member_message",
        creditCost: Number(teamMessageFeature.credits),
        enabled: teamMessageFeature.enabled !== false,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.uid,
      } as never);
    }

    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: actor.uid,
      actorEmail: actor.email ?? null,
      action: "admin.pricing_update",
      target: "config/pricing",
      metadata: { before: current, after: merged, summary: "Updated platform pricing and features" },
    });
    return merged;
  });

const creditAction = z.object({
  idToken: z.string().min(20),
  uid: z.string().trim().min(1).max(128),
  action: z.enum(["grant", "remove"]),
  credits: z.number().int().min(1).max(1_000_000),
  /** Mandatory: every administrator credit movement must be explained. */
  reason: z.string().trim().min(4).max(300),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

export const adminAdjustCredits = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => creditAction.parse(data))
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "billing.manage");
    const { adminAdjust } = await import("./credit-ledger.server");
    const { balance } = await adminAdjust({
      actor: { uid: actor.uid, email: actor.email ?? null },
      uid: data.uid,
      credits: data.credits,
      action: data.action,
      reason: data.reason,
      ...(data.idempotencyKey ? { idempotencyKey: data.idempotencyKey } : {}),
    });
    return balance;
  });

/* -------------------------------------------------------------------------- */
/* Secure credit management console                                            */
/* -------------------------------------------------------------------------- */

/** Find accounts by email, BQ user id, name or uid. */
export const adminFindUsers = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), query: z.string().trim().min(2).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "users.read");
    const { findUsers } = await import("./credits.server");
    return findUsers(data.query, 20);
  });

/** One account's balance plus its full credit history. */
export const adminUserCredits = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), uid: z.string().trim().min(1).max(128) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "billing.read");
    const credits = await import("./credits.server");
    const [balance, transactions, users] = await Promise.all([
      credits.getBalance(data.uid),
      credits.listUserTransactions(data.uid, 200),
      credits.findUsers(data.uid, 1),
    ]);
    return { balance, transactions, profile: users[0] ?? null };
  });

/** Reverse a previous credit movement (writes the opposite entry). */
export const adminReverseTransaction = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        transactionId: z.string().trim().min(6).max(160),
        reason: z.string().trim().min(4).max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "billing.manage");
    const { adminReverse } = await import("./credit-ledger.server");
    const { balance, reversalId } = await adminReverse({
      actor: { uid: actor.uid, email: actor.email ?? null },
      transactionId: data.transactionId,
      reason: data.reason,
    });
    return { balance, reversalId };
  });

/** Read or switch Admin Test Mode (credit-free feature testing). */
export const adminTestMode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), enabled: z.boolean().optional() }).parse(data),
  )
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "system.manage");
    const credits = await import("./credits.server");
    if (typeof data.enabled === "boolean") {
      return credits.setAdminTestMode(data.enabled, {
        uid: actor.uid,
        email: actor.email ?? null,
      });
    }
    return credits.getAdminTestMode();
  });

/** Smart Camera quality policy (ceiling, thresholds, permission behaviour). */
export const adminSaveCameraQuality = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        policy: z.object({
          smartEnabled: z.boolean(),
          askBeforeUpgrade: z.boolean(),
          defaultQuality: z.enum(["standard", "hd", "2k", "4k"]),
          maxQuality: z.enum(["standard", "hd", "2k", "4k"]),
          sharpnessFloor: z.number().min(0.005).max(0.5),
          darkFloor: z.number().min(0.01).max(0.6),
          brightCeiling: z.number().min(0.5).max(0.995),
          minSecondsAffordable: z.number().int().min(5).max(600),
          cooldownSeconds: z.number().int().min(5).max(600),
        }),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "pricing.manage");
    const credits = await import("./credits.server");
    const { normalisePolicy } = await import("./camera-quality");
    const current = await credits.getPricing(true);
    const cameraQuality = normalisePolicy(data.policy);
    const next = { ...current, cameraQuality, updatedAt: new Date().toISOString() };
    await credits.savePricing(next);
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: actor.uid,
      actorEmail: actor.email ?? null,
      action: "admin.camera_quality_policy",
      target: "config/pricing",
      metadata: { before: current.cameraQuality, after: cameraQuality, summary: "Updated adaptive camera quality policy" },
    });
    return cameraQuality;
  });

const purchaseAction = z.object({
  idToken: z.string().min(20),
  purchaseId: z.string().trim().min(4).max(80),
  action: z.enum(["complete", "refund", "fail"]),
});

/** Approve a pending order (adds credits) or refund a completed one. */
export const adminManagePurchase = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => purchaseAction.parse(data))
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "billing.read");
    const credits = await import("./credits.server");
    const purchase = await credits.getPurchase(data.purchaseId);
    if (!purchase) throw new Error("Order not found.");

    if (data.action === "fail") {
      await credits.setPurchaseStatus(data.purchaseId, "failed");
      return { ok: true };
    }

    if (data.action === "complete") {
      if (purchase.status === "completed") throw new Error("Order is already completed.");
      // Single fulfilment path shared with Paystack — idempotent and ledgered.
      await credits.fulfilPurchase(data.purchaseId, {
        note: `Approved by ${actor.email ?? "admin"}`,
      });
      return { ok: true };
    }

    // refund
    if (purchase.status !== "completed") throw new Error("Only completed orders can be refunded.");
    await credits.removeCredits({
      uid: purchase.uid,
      credits: purchase.credits,
      note: `Refund ${purchase.receiptNo}`,
    });
    await credits.setPurchaseStatus(data.purchaseId, "refunded");
    return { ok: true };
  });

/* -------------------------------------------------------------------------- */
/* Credit simulator + background reconciliation                                */
/* -------------------------------------------------------------------------- */

/**
 * "What would this cost?" — paste a predicted token set and see the BQ Credits
 * it would consume under the current (or a proposed) conversion rate and model
 * multiplier, before saving any settings.
 */
export const adminSimulateCredits = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        inputTokens: z.number().int().min(0).max(2_000_000),
        outputTokens: z.number().int().min(0).max(2_000_000),
        cachedInputTokens: z.number().int().min(0).max(2_000_000).default(0),
        tier: z.enum(["normal", "complex", "extreme"]).default("normal"),
        /** Optional proposed overrides — nothing is saved by this call. */
        conversionRate: z.number().min(0.0001).max(1_000).optional(),
        multiplier: z.number().min(0).max(1_000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const models = await import("./ai-models.server");
    const config = await models.getAiModelConfig(true);
    const modelId = models.openAiModelForTier(data.tier, config);
    const liveMultiplier = models.modelMultiplier(modelId, config.metering);
    const metering = {
      ...config.metering,
      ...(data.conversionRate === undefined ? {} : { conversionRate: data.conversionRate }),
      ...(data.multiplier === undefined
        ? {}
        : { modelMultipliers: { ...config.metering.modelMultipliers, [data.tier]: data.multiplier } }),
    };
    const usage = {
      inputTokens: data.inputTokens,
      outputTokens: data.outputTokens,
      cachedInputTokens: data.cachedInputTokens,
    };
    const simulatedMultiplier = data.multiplier ?? liveMultiplier;
    const credits = models.creditsForUsage(usage, metering, modelId);
    const current = models.creditsForUsage(usage, config.metering, modelId);
    return {
      tier: data.tier,
      modelId,
      credits,
      currentCredits: current,
      difference: models.round(credits - current, config.metering.precision),
      conversionRate: metering.conversionRate,
      multiplier: simulatedMultiplier,
      liveMultiplier,
      providerCostUsd: models.providerCostUsd(usage, metering, modelId),
      preflightEstimate: models.estimateCreditsForRequest({
        inputTokens: data.inputTokens,
        expectedOutputTokens: data.outputTokens || undefined,
        modelId,
        metering,
      }),
      minimumCredits: metering.minimumCredits,
    };
  });

/** Read the reconciliation feed, optionally running a fresh pass first. */
export const adminReconciliation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), run: z.boolean().optional() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "audit.read");
    const reconcile = await import("./reconciliation.server");
    const run = data.run === true ? await reconcile.runCreditReconciliation(400) : null;
    const findings = await reconcile.listReconciliationFindings(120);
    return {
      findings,
      lastRun: run
        ? { scanned: run.scanned, released: run.released, alerted: run.alerted, ranAt: run.ranAt }
        : null,
      open: findings.filter((f) => !f.autoResolved).length,
    };
  });
