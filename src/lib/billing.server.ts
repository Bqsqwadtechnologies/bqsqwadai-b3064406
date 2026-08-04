/**
 * Premium subscription billing for the two paid modules (Business Plan and
 * BQ Sqwad Learning).
 *
 * Rules enforced here, on the server only:
 *  - a module is unlocked only by a verified subscription record;
 *  - a 3-day free trial requires a *verified* payment method first, so the
 *    card authorisation is stored before the trial starts;
 *  - auto-renewal is on by default and is charged from that stored
 *    authorisation. A failed charge revokes premium access immediately.
 *
 * Nothing in this file trusts client input: plans, prices and periods are all
 * resolved from the server-side catalogues.
 */
import { adminGetDoc, adminQuery, adminSetDoc } from "./firebase-admin.server";

export type PremiumModule = "business" | "education";
export type BillingCycleAny = "monthly" | "termly" | "yearly";

export const CYCLE_DAYS: Record<BillingCycleAny, number> = {
  monthly: 30,
  termly: 120,
  yearly: 365,
};

/** Days of free trial offered before the first real charge. */
export const TRIAL_DAYS = 3;

/** Small verification charge that proves the card works and yields a token. */
export const VERIFICATION_AMOUNT = 1;

/* -------------------------------------------------------------------------- */
/* Payment methods                                                            */
/* -------------------------------------------------------------------------- */

export type StoredPaymentMethod = {
  authorizationCode: string;
  brand: string;
  last4: string;
  email: string;
  addedAt: string;
  reusable: boolean;
};

export type MaskedPaymentMethod = {
  brand: string;
  last4: string;
  addedAt: string;
} | null;

export async function savePaymentMethod(
  uid: string,
  input: { authorizationCode: string; brand?: string; last4?: string; email: string },
): Promise<void> {
  await adminSetDoc(`paymentMethods/${uid}`, {
    authorizationCode: input.authorizationCode,
    brand: input.brand ?? "card",
    last4: input.last4 ?? "••••",
    email: input.email,
    reusable: true,
    addedAt: new Date().toISOString(),
  });
}

export async function getPaymentMethod(uid: string): Promise<StoredPaymentMethod | null> {
  const doc = await adminGetDoc(`paymentMethods/${uid}`);
  if (!doc?.authorizationCode) return null;
  return {
    authorizationCode: String(doc.authorizationCode),
    brand: String(doc.brand ?? "card"),
    last4: String(doc.last4 ?? "••••"),
    email: String(doc.email ?? ""),
    addedAt: String(doc.addedAt ?? ""),
    reusable: doc.reusable !== false,
  };
}

export function maskPaymentMethod(pm: StoredPaymentMethod | null): MaskedPaymentMethod {
  if (!pm) return null;
  return { brand: pm.brand, last4: pm.last4, addedAt: pm.addedAt };
}

export async function removePaymentMethod(uid: string): Promise<void> {
  await adminSetDoc(`paymentMethods/${uid}`, {
    authorizationCode: "",
    reusable: false,
    removedAt: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* Checkout intents                                                           */
/* -------------------------------------------------------------------------- */

export type BillingIntent = {
  reference: string;
  uid: string;
  email: string;
  module: PremiumModule;
  planId: string;
  planName: string;
  cycle: BillingCycleAny;
  /** Price of the *plan* (what auto-renewal will charge). */
  planAmount: number;
  /** Amount actually charged at checkout (verification fee for trials). */
  chargeAmount: number;
  currency: string;
  trial: boolean;
  status: "pending" | "completed" | "failed";
  createdAt: string;
};

export async function saveIntent(intent: Omit<BillingIntent, "createdAt">): Promise<void> {
  await adminSetDoc(`billingIntents/${intent.reference}`, {
    ...intent,
    createdAt: new Date().toISOString(),
  });
}

export async function getIntent(reference: string): Promise<BillingIntent | null> {
  const doc = await adminGetDoc(`billingIntents/${reference}`);
  if (!doc) return null;
  return {
    reference,
    uid: String(doc.uid ?? ""),
    email: String(doc.email ?? ""),
    module: (String(doc.module ?? "business") as PremiumModule) ?? "business",
    planId: String(doc.planId ?? ""),
    planName: String(doc.planName ?? ""),
    cycle: (String(doc.cycle ?? "monthly") as BillingCycleAny) ?? "monthly",
    planAmount: Number(doc.planAmount) || 0,
    chargeAmount: Number(doc.chargeAmount) || 0,
    currency: String(doc.currency ?? "USD"),
    trial: doc.trial === true,
    status: (String(doc.status ?? "pending") as BillingIntent["status"]) ?? "pending",
    createdAt: String(doc.createdAt ?? ""),
  };
}

export async function setIntentStatus(
  reference: string,
  status: BillingIntent["status"],
): Promise<void> {
  await adminSetDoc(`billingIntents/${reference}`, {
    status,
    updatedAt: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* Receipts / billing history                                                 */
/* -------------------------------------------------------------------------- */

export type BillingReceipt = {
  id: string;
  uid: string;
  module: PremiumModule;
  planName: string;
  cycle: BillingCycleAny;
  amount: number;
  currency: string;
  reference: string;
  kind: "verification" | "subscription" | "renewal";
  status: "paid" | "failed";
  createdAt: string;
};

export async function recordReceipt(
  input: Omit<BillingReceipt, "id" | "createdAt"> & { email?: string },
): Promise<void> {
  const id = `${input.reference}-${input.kind}`;
  await adminSetDoc(`billingReceipts/${id}`, {
    uid: input.uid,
    module: input.module,
    planName: input.planName,
    cycle: input.cycle,
    amount: input.amount,
    currency: input.currency,
    reference: input.reference,
    kind: input.kind,
    status: input.status,
    createdAt: new Date().toISOString(),
  });
  if (input.status === "paid" && input.amount > 0) {
    await adminSetDoc(`payments/${id}`, {
      uid: input.uid,
      email: input.email ?? "",
      amount: input.amount,
      currency: input.currency,
      kind: input.module === "business" ? "business" : "education",
      createdAt: new Date().toISOString(),
    });
  }
}

export async function listReceipts(uid: string, limit = 60): Promise<BillingReceipt[]> {
  const rows = await adminQuery({ from: [{ collectionId: "billingReceipts" }], limit: 400 });
  return rows
    .filter((r) => String(r.uid ?? "") === uid)
    .map((r) => ({
      id: String(r.id ?? r.reference ?? ""),
      uid,
      module: (String(r.module ?? "business") as PremiumModule) ?? "business",
      planName: String(r.planName ?? ""),
      cycle: (String(r.cycle ?? "monthly") as BillingCycleAny) ?? "monthly",
      amount: Number(r.amount) || 0,
      currency: String(r.currency ?? "USD"),
      reference: String(r.reference ?? ""),
      kind: (String(r.kind ?? "subscription") as BillingReceipt["kind"]) ?? "subscription",
      status: (String(r.status ?? "paid") as BillingReceipt["status"]) ?? "paid",
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/* -------------------------------------------------------------------------- */
/* Catalogue + pricing (server-resolved, never trusted from the client)       */
/* -------------------------------------------------------------------------- */

export type PremiumPlan = {
  module: PremiumModule;
  id: string;
  name: string;
  tagline: string;
  features: string[];
  highlight: boolean;
  /** Price per available billing frequency. */
  prices: Partial<Record<BillingCycleAny, number>>;
  currency: string;
};

export async function premiumCatalog(country: string | null): Promise<PremiumPlan[]> {
  const business = await import("./business.server");
  const pricing = await business.getBusinessPricing();
  const businessPlans: PremiumPlan[] = pricing.tiers
    .filter((tier) => tier.enabled && tier.monthly > 0 && tier.custom !== true)
    .map((tier) => ({
      module: "business" as const,
      id: tier.id,
      name: tier.name,
      tagline: tier.tagline ?? "AI assistants for your company",
      features: tier.highlights?.length ? tier.highlights : (tier.features ?? []),
      highlight: tier.popular === true,
      prices: { monthly: tier.monthly, yearly: tier.yearly },
      currency: pricing.currency,
    }));

  const { pricedPlans } = await import("./learning-guard.server");
  const learning = await pricedPlans(country);
  const educationPlans: PremiumPlan[] = learning
    .filter((plan) => plan.price.monthly > 0)
    .map((plan) => ({
      module: "education" as const,
      id: plan.id,
      name: plan.name,
      tagline: plan.tagline,
      features: plan.features,
      highlight: plan.highlight === true,
      prices: {
        monthly: plan.price.monthly,
        termly: plan.price.termly,
        yearly: plan.price.yearly,
      },
      currency: "USD",
    }));

  return [...businessPlans, ...educationPlans];
}

export async function resolvePlan(
  module: PremiumModule,
  planId: string,
  cycle: BillingCycleAny,
  country: string | null,
): Promise<{ plan: PremiumPlan; amount: number }> {
  const catalog = await premiumCatalog(country);
  const plan = catalog.find((p) => p.module === module && p.id === planId);
  if (!plan) throw new Error("That plan is no longer available.");
  const amount = plan.prices[cycle] ?? 0;
  if (!(amount > 0)) throw new Error("That billing frequency is not available for this plan.");
  return { plan, amount };
}

/* -------------------------------------------------------------------------- */
/* Activation                                                                 */
/* -------------------------------------------------------------------------- */

/** Writes the education (BQ Sqwad Learning) subscription record. */
export async function activateEducation(input: {
  uid: string;
  email: string;
  planId: string;
  cycle: BillingCycleAny;
  amount: number;
  currency: string;
  reference?: string;
  trial?: boolean;
  autoRenew?: boolean;
}): Promise<void> {
  const { getLearningSubscription } = await import("./learning.server");
  const current = await getLearningSubscription(input.uid);
  const now = Date.now();
  const currentEnd = current.expiresAt ? Date.parse(current.expiresAt) : 0;
  const base = !input.trial && currentEnd > now ? currentEnd : now;
  const days = input.trial ? TRIAL_DAYS : CYCLE_DAYS[input.cycle];
  await adminSetDoc(`learningSubs/${input.uid}`, {
    uid: input.uid,
    email: input.email,
    planId: input.planId,
    period: input.cycle,
    status: "active",
    startedAt: current.startedAt || new Date(now).toISOString(),
    expiresAt: new Date(base + days * 86_400_000).toISOString(),
    minutesUsed: current.planId === input.planId ? current.minutesUsed : 0,
    minutesResetAt: current.minutesResetAt,
    trialing: input.trial === true,
    trialUsed: true,
    autoRenew: input.autoRenew !== false,
    amount: input.amount,
    currency: input.currency,
    reference: input.reference ?? "",
    paymentFailed: false,
    updatedAt: new Date(now).toISOString(),
  });
}

/** Fulfils a verified checkout: stores the card, then unlocks the module. */
export async function fulfilIntent(
  intent: BillingIntent,
  verified: {
    authorizationCode?: string;
    brand?: string;
    last4?: string;
    email?: string;
  },
): Promise<void> {
  if (verified.authorizationCode) {
    await savePaymentMethod(intent.uid, {
      authorizationCode: verified.authorizationCode,
      ...(verified.brand ? { brand: verified.brand } : {}),
      ...(verified.last4 ? { last4: verified.last4 } : {}),
      email: verified.email ?? intent.email,
    });
  }

  if (intent.module === "business") {
    const business = await import("./business.server");
    await business.activateSubscription({
      uid: intent.uid,
      email: intent.email,
      tierId: intent.planId,
      tierName: intent.planName,
      cycle: intent.cycle === "yearly" ? "yearly" : "monthly",
      amount: intent.planAmount,
      currency: intent.currency,
      reference: intent.reference,
      trial: intent.trial,
      autoRenew: true,
      ...(intent.trial ? { days: TRIAL_DAYS } : {}),
    });
  } else {
    await activateEducation({
      uid: intent.uid,
      email: intent.email,
      planId: intent.planId,
      cycle: intent.cycle,
      amount: intent.planAmount,
      currency: intent.currency,
      reference: intent.reference,
      trial: intent.trial,
      autoRenew: true,
    });
  }

  await recordReceipt({
    uid: intent.uid,
    email: intent.email,
    module: intent.module,
    planName: intent.planName,
    cycle: intent.cycle,
    amount: intent.chargeAmount,
    currency: intent.currency,
    reference: intent.reference,
    kind: intent.trial ? "verification" : "subscription",
    status: "paid",
  });
  await setIntentStatus(intent.reference, "completed");
}

/* -------------------------------------------------------------------------- */
/* Auto-renewal                                                              */
/* -------------------------------------------------------------------------- */

export type MySubscription = {
  module: PremiumModule;
  label: string;
  planId: string;
  planName: string;
  cycle: BillingCycleAny;
  status: string;
  active: boolean;
  trialing: boolean;
  autoRenew: boolean;
  amount: number;
  currency: string;
  renewsAt: string | null;
  paymentFailed: boolean;
};

export async function mySubscriptions(uid: string): Promise<MySubscription[]> {
  const out: MySubscription[] = [];

  const business = await import("./business.server");
  const sub = await business.getSubscription(uid);
  if (sub && sub.status !== "none") {
    const access = await business.getAccess(uid);
    out.push({
      module: "business",
      label: "Business Plan",
      planId: sub.tierId,
      planName: sub.tierName,
      cycle: sub.cycle === "yearly" ? "yearly" : "monthly",
      status: access.status,
      active: access.active,
      trialing: sub.status === "trialing",
      autoRenew: sub.autoRenew,
      amount: sub.amount,
      currency: sub.currency,
      renewsAt: sub.expiresAt || null,
      paymentFailed: sub.suspended,
    });
  }

  const doc = await adminGetDoc(`learningSubs/${uid}`);
  if (doc && String(doc.status ?? "free") !== "free") {
    const { learningPlanById } = await import("./learning-catalog");
    const expiresAt = String(doc.expiresAt ?? "");
    const live = expiresAt ? Date.parse(expiresAt) > Date.now() : false;
    out.push({
      module: "education",
      label: "BQ Sqwad Learning",
      planId: String(doc.planId ?? ""),
      planName: learningPlanById(String(doc.planId ?? "")).name,
      cycle: (String(doc.period ?? "monthly") as BillingCycleAny) ?? "monthly",
      status: live ? (doc.trialing === true ? "trialing" : "active") : "expired",
      active: live && String(doc.status) === "active",
      trialing: doc.trialing === true,
      autoRenew: doc.autoRenew !== false,
      amount: Number(doc.amount) || 0,
      currency: String(doc.currency ?? "USD"),
      renewsAt: expiresAt || null,
      paymentFailed: doc.paymentFailed === true,
    });
  }

  return out;
}

export async function setAutoRenew(
  uid: string,
  module: PremiumModule,
  enabled: boolean,
): Promise<void> {
  if (module === "business") {
    const business = await import("./business.server");
    await business.setAutoRenew(uid, enabled);
  } else {
    await adminSetDoc(`learningSubs/${uid}`, {
      autoRenew: enabled,
      updatedAt: new Date().toISOString(),
    });
  }
}

/** Cancels renewal; paid access continues until the current period ends. */
export async function cancelModule(uid: string, module: PremiumModule): Promise<void> {
  if (module === "business") {
    const business = await import("./business.server");
    await business.cancelSubscription(uid, false);
  } else {
    await adminSetDoc(`learningSubs/${uid}`, {
      autoRenew: false,
      cancelledAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }
}

function renewalReference(module: PremiumModule): string {
  return `RN${module === "business" ? "B" : "E"}${Date.now().toString(36).toUpperCase()}${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

/**
 * Charges every subscription whose period has ended and that still has
 * auto-renewal on. A failed charge revokes premium access immediately, which is
 * what the module gates then read.
 */
export async function runRenewals(limit = 200): Promise<{
  charged: number;
  failed: number;
  skipped: number;
}> {
  const paystack = await import("./paystack.server");
  const business = await import("./business.server");
  const now = Date.now();
  let charged = 0;
  let failed = 0;
  let skipped = 0;

  const due: Array<{ uid: string; module: PremiumModule }> = [];

  for (const row of await adminQuery({
    from: [{ collectionId: "businessSubscriptions" }],
    limit,
  })) {
    const expiresAt = String(row.expiresAt ?? "");
    if (row.autoRenew !== true || row.suspended === true) continue;
    if (!expiresAt || Date.parse(expiresAt) > now) continue;
    due.push({ uid: String(row.uid ?? row.id ?? ""), module: "business" });
  }
  for (const row of await adminQuery({ from: [{ collectionId: "learningSubs" }], limit })) {
    const expiresAt = String(row.expiresAt ?? "");
    if (row.autoRenew === false || String(row.status ?? "free") === "free") continue;
    if (!expiresAt || Date.parse(expiresAt) > now) continue;
    due.push({ uid: String(row.uid ?? row.id ?? ""), module: "education" });
  }

  for (const item of due) {
    if (!item.uid) continue;
    const subs = await mySubscriptions(item.uid);
    const sub = subs.find((s) => s.module === item.module);
    if (!sub) {
      skipped += 1;
      continue;
    }
    const pm = await getPaymentMethod(item.uid);
    let amount = sub.amount;
    try {
      const resolved = await resolvePlan(item.module, sub.planId, sub.cycle, null);
      amount = resolved.amount;
    } catch {
      /* keep the stored amount if the catalogue changed */
    }
    if (!pm?.authorizationCode || !(amount > 0)) {
      await revokeForFailedPayment(item.uid, item.module);
      failed += 1;
      continue;
    }

    const reference = renewalReference(item.module);
    try {
      // Renew in the exact currency the card was authorised in — a saved
      // Paystack authorization can only be charged in its original currency.
      const settlement = paystack.settlementAmount(amount, sub.currency, sub.currency);
      const result = await paystack.chargeAuthorization({
        email: pm.email,
        amount: settlement.amount,
        currency: settlement.currency,
        authorizationCode: pm.authorizationCode,
        reference,
        metadata: { uid: item.uid, module: item.module, planId: sub.planId, renewal: true },
      });
      if (result.status !== "success") throw new Error("charge declined");

      if (item.module === "business") {
        await business.activateSubscription({
          uid: item.uid,
          email: pm.email,
          tierId: sub.planId,
          tierName: sub.planName,
          cycle: sub.cycle === "yearly" ? "yearly" : "monthly",
          amount: settlement.amount,
          currency: settlement.currency,
          reference,
          autoRenew: true,
        });
      } else {
        await activateEducation({
          uid: item.uid,
          email: pm.email,
          planId: sub.planId,
          cycle: sub.cycle,
          amount: settlement.amount,
          currency: settlement.currency,
          reference,
          autoRenew: true,
        });
      }
      await recordReceipt({
        uid: item.uid,
        email: pm.email,
        module: item.module,
        planName: sub.planName,
        cycle: sub.cycle,
        amount: settlement.amount,
        currency: settlement.currency,
        reference,
        kind: "renewal",
        status: "paid",
      });
      charged += 1;
    } catch {
      await recordReceipt({
        uid: item.uid,
        module: item.module,
        planName: sub.planName,
        cycle: sub.cycle,
        amount,
        currency: sub.currency,
        reference,
        kind: "renewal",
        status: "failed",
      });
      await revokeForFailedPayment(item.uid, item.module);
      failed += 1;
    }
  }

  return { charged, failed, skipped };
}

/** Premium access is revoked the moment a renewal charge fails. */
export async function revokeForFailedPayment(
  uid: string,
  module: PremiumModule,
): Promise<void> {
  if (module === "business") {
    await adminSetDoc(`businessSubscriptions/${uid}`, {
      status: "expired",
      autoRenew: true,
      suspended: true,
      paymentFailed: true,
      updatedAt: new Date().toISOString(),
    });
  } else {
    await adminSetDoc(`learningSubs/${uid}`, {
      status: "expired",
      paymentFailed: true,
      updatedAt: new Date().toISOString(),
    });
  }
}