import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function requireAdmin(idToken: string) {
  const admin = await import("./firebase-admin.server");
  const user = await admin.verifyIdToken(idToken);
  if (!user.isAdmin) throw new Error("Forbidden: administrator access required");
  return user;
}

/** Full credit/economy console payload. */
export const getCreditAdminState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const credits = await import("./credits.server");
    const [pricing, transactions, purchases, sessions] = await Promise.all([
      credits.getPricing(true),
      credits.listAllTransactions(400),
      credits.listPurchases(undefined, 200),
      credits.listCameraSessions(200),
    ]);

    const completed = purchases.filter((p) => p.status === "completed");
    const revenue = completed.reduce((sum, p) => sum + p.amount, 0);
    const creditsSold = completed.reduce((sum, p) => sum + p.credits, 0);
    const creditsSpent = transactions
      .filter((t) => t.credits < 0)
      .reduce((sum, t) => sum + Math.abs(t.credits), 0);

    const spendByFeature: Record<string, number> = {};
    for (const t of transactions) {
      if (t.credits >= 0) continue;
      spendByFeature[t.feature] = (spendByFeature[t.feature] ?? 0) + Math.abs(t.credits);
    }

    const cameraSeconds = sessions.reduce((s, x) => s + x.seconds, 0);
    const cameraCredits = sessions.reduce((s, x) => s + x.creditsSpent, 0);

    return {
      pricing,
      transactions: transactions.slice(0, 100),
      purchases: purchases.slice(0, 100),
      totals: {
        revenue,
        creditsSold,
        creditsSpent,
        pendingOrders: purchases.filter((p) => p.status === "pending").length,
        currency: pricing.currency,
      },
      spendByFeature: Object.entries(spendByFeature)
        .map(([feature, credits]) => ({ feature, credits }))
        .sort((a, b) => b.credits - a.credits),
      camera: {
        sessions: sessions.length,
        seconds: cameraSeconds,
        credits: cameraCredits,
        averageSeconds: sessions.length ? Math.round(cameraSeconds / sessions.length) : 0,
        recent: sessions.slice(0, 20),
      },
    };
  });

/** Replace the whole pricing document (features, video, packages, promos...). */
export const savePricingConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), pricing: z.record(z.string(), z.unknown()) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { savePricing } = await import("./credits.server");
    const { DEFAULT_PRICING } = await import("./pricing");
    const merged = { ...DEFAULT_PRICING, ...(data.pricing as object) };
    return savePricing(merged as typeof DEFAULT_PRICING);
  });

const creditAction = z.object({
  idToken: z.string().min(20),
  uid: z.string().trim().min(1).max(128),
  action: z.enum(["grant", "remove"]),
  credits: z.number().int().min(1).max(1_000_000),
  note: z.string().trim().max(200).optional(),
});

export const adminAdjustCredits = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => creditAction.parse(data))
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken);
    const credits = await import("./credits.server");
    const balance =
      data.action === "grant"
        ? await credits.grantCredits({
            uid: data.uid,
            credits: data.credits,
            feature: "admin-grant",
            note: data.note ?? `Granted by ${actor.email ?? "admin"}`,
          })
        : await credits.removeCredits({
            uid: data.uid,
            credits: data.credits,
            note: data.note ?? `Removed by ${actor.email ?? "admin"}`,
          });
    return balance;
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
    const actor = await requireAdmin(data.idToken);
    const credits = await import("./credits.server");
    const purchase = await credits.getPurchase(data.purchaseId);
    if (!purchase) throw new Error("Order not found.");

    if (data.action === "fail") {
      await credits.setPurchaseStatus(data.purchaseId, "failed");
      return { ok: true };
    }

    if (data.action === "complete") {
      if (purchase.status === "completed") throw new Error("Order is already completed.");
      const pricing = await credits.getPricing();
      if (purchase.kind === "subscription") {
        const plan = pricing.subscriptions.find((p) => p.id === purchase.planId);
        await credits.grantSubscriptionCredits({
          uid: purchase.uid,
          credits: purchase.credits,
          period: plan?.period ?? "monthly",
          planId: purchase.planId,
          amount: purchase.amount,
          currency: purchase.currency,
          reference: purchase.receiptNo,
        });
      } else {
        await credits.grantCredits({
          uid: purchase.uid,
          credits: purchase.credits,
          feature: `package:${purchase.planId}`,
          type: "purchase",
          amount: purchase.amount,
          currency: purchase.currency,
          reference: purchase.receiptNo,
          note: `Approved by ${actor.email ?? "admin"}`,
        });
      }
      await credits.setPurchaseStatus(data.purchaseId, "completed");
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