/**
 * Server functions for the recurring subscription flow.
 *
 * The browser only ever sends a BQ plan id. Prices, Paystack plan codes and
 * entitlements are all resolved on the server from src/lib/paystack-plans.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  BQ_PLANS,
  INTERVAL_SHORT,
  formatNaira,
  type BqPlan,
} from "./paystack-plans";

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

function publicPlan(plan: BqPlan) {
  return {
    planId: plan.planId,
    name: plan.name,
    module: plan.module,
    category: plan.category,
    priceNaira: plan.priceNaira,
    priceLabel: formatNaira(plan.priceNaira),
    per: INTERVAL_SHORT[plan.billingInterval],
    credits: plan.credits,
    interval: plan.billingInterval,
    description: plan.description,
    popular: plan.popular,
  };
}

/** The published Naira plan catalogue. Safe for anonymous visitors. */
export const listSubscriptionPlans = createServerFn({ method: "GET" }).handler(async () => ({
  currency: "NGN" as const,
  plans: BQ_PLANS.filter((p) => p.active).map(publicPlan),
}));

/** Starts a real Paystack recurring subscription and returns the checkout URL. */
export const startSubscription = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        planId: z.string().trim().min(2).max(80),
        origin: z.string().trim().url().max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { startRecurringCheckout } = await import("./subscriptions.server");
    return startRecurringCheckout({
      uid: user.uid,
      email: user.email ?? "",
      planId: data.planId,
      origin: data.origin,
    });
  });

/** Return leg from Paystack: verifies and delivers if the webhook is late. */
export const confirmSubscription = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        reference: z.string().trim().min(6).max(160),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { confirmRecurringReference } = await import("./subscriptions.server");
    return confirmRecurringReference(user.uid, data.reference);
  });

/** The signed-in user's recurring subscriptions. */
export const myRecurringSubscriptions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { listMySubscriptions } = await import("./subscriptions.server");
    return { subscriptions: await listMySubscriptions(user.uid) };
  });

/** Turns auto-renewal off. Access continues until the paid period ends. */
export const cancelRecurringSubscription = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), planId: z.string().trim().min(2).max(80) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { cancelSubscription } = await import("./subscriptions.server");
    return cancelSubscription(user.uid, data.planId);
  });

/**
 * Admin: mirrors the code plan catalogue into Firestore `plans` for reporting.
 * The code file stays the source of truth for every price and plan code.
 */
export const adminSyncPlanCatalog = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Forbidden: administrator access required");
    const { syncPlanCatalog } = await import("./subscriptions.server");
    return syncPlanCatalog();
  });

/** One-time migration. Only a Super Admin with an unlocked admin session may run it. */
export const adminBackfillPaystackEntitlements = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const access = await import("@/lib/admin-access.server");
    const guard = await import("@/lib/learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "pricing.manage", await guard.callerIp());
    if (identity.role !== "super_admin") throw new Error("Forbidden: Super Admin access required.");
    const { backfillActivePaystackEntitlements } = await import("./subscriptions.server");
    return backfillActivePaystackEntitlements();
  });
