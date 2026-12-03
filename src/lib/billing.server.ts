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

export type PremiumModule = "business" | "education" | "companion";
export type BillingCycleAny = "monthly" | "termly" | "yearly";

export const CYCLE_DAYS: Record<BillingCycleAny, number> = {
  monthly: 30,
  termly: 120,
  yearly: 365,
};

/** Days of free trial offered before the first real charge. */
export const TRIAL_DAYS = 3;

/**
 * The trial itself is completely free — the user is never charged during it.
 *
 * Paystack has no zero-amount "setup" transaction, so to tokenise a card we run
 * the smallest possible authorisation and refund it immediately after the token
 * is stored (see `fulfilIntent`). The customer's net charge for starting a
 * trial is therefore 0.
 */
export const VERIFICATION_AMOUNT = 1;

/** What the user actually pays to start a trial. Always zero. */
export const TRIAL_CHARGE = 0;

/** Hours before trial end at which reminders are sent. */
export const REMINDER_STAGES = [48, 24] as const;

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
  const now = new Date().toISOString();
  await Promise.all([
    adminSetDoc(`paymentMethods/${uid}`, {
      authorizationCode: input.authorizationCode,
      brand: input.brand ?? "card",
      last4: input.last4 ?? "••••",
      email: input.email,
      reusable: true,
      addedAt: now,
    }),
    adminSetDoc(`users/${uid}`, {
      cardVerified: true,
      cardVerifiedAt: now,
      verifiedCardBrand: input.brand ?? "card",
      verifiedCardLast4: input.last4 ?? "••••",
      updatedAt: now,
    }),
  ]);
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: uid,
    actorEmail: input.email,
    action: "billing.payment_method.save",
    target: `paymentMethods/${uid}`,
    metadata: { brand: input.brand ?? "card", last4: input.last4 ?? "••••" },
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
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: uid,
    action: "billing.payment_method.remove",
    target: `paymentMethods/${uid}`,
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
      kind: input.module,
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
  /** Price is a floor ("Starting at"), not a fixed monthly rate. */
  startingAt?: boolean;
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
      ...(tier.startingAt === true ? { startingAt: true } : {}),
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

  const { COMPANION_PAID_PLANS } = await import("./companion-catalog");
  const companionPlans: PremiumPlan[] = COMPANION_PAID_PLANS.map((plan) => ({
    module: "companion" as const,
    id: plan.id,
    name: plan.name,
    tagline: plan.tagline,
    features: plan.features,
    highlight: plan.highlight === true,
    prices: { monthly: plan.monthly, yearly: plan.yearly },
    currency: "USD",
  }));

  return [...businessPlans, ...educationPlans, ...companionPlans];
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

  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: input.uid,
    actorEmail: input.email,
    action:
      currentEnd > now && !input.trial
        ? "billing.subscription.renewed"
        : "billing.subscription.activated",
    target: `education:${input.planId}`,
    amount: input.amount,
    metadata: {
      currency: input.currency,
      cycle: input.cycle,
      reference: input.reference,
      trial: input.trial === true,
    },
  });
}

/** Writes the Loneliness AI (companion) subscription record. */
export async function activateCompanion(input: {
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
  const existing = await adminGetDoc(`companionSubs/${input.uid}`);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const currentEnd = existing?.expiresAt ? Date.parse(String(existing.expiresAt)) : 0;
  const isCenturyExpiry = currentEnd > now + 5 * 365 * 86_400_000;
  const upgradingFromFree =
    existing?.planId === "companion_free" ||
    existing?.planId === "companionfree" ||
    isCenturyExpiry;
  // Free plans or century dates must never roll over into paid subscription renewals
  const base = !input.trial && !upgradingFromFree && currentEnd > now && !isCenturyExpiry
    ? currentEnd
    : now;
  const days = input.trial ? TRIAL_DAYS : CYCLE_DAYS[input.cycle];
  await adminSetDoc(`companionSubs/${input.uid}`, {
    uid: input.uid,
    email: input.email,
    planId: input.planId,
    period: input.cycle,
    status: "active",
    startedAt: upgradingFromFree ? nowIso : String(existing?.startedAt ?? "") || nowIso,
    expiresAt: new Date(base + days * 86_400_000).toISOString(),
    trialing: input.trial === true,
    trialUsed: existing?.trialUsed === true || input.trial === true,
    autoRenew: input.autoRenew !== false,
    amount: input.amount,
    currency: input.currency,
    reference: input.reference ?? "",
    paymentFailed: false,
    updatedAt: new Date(now).toISOString(),
  });

  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: input.uid,
    actorEmail: input.email,
    action:
      currentEnd > now && !input.trial && !upgradingFromFree
        ? "billing.subscription.renewed"
        : "billing.subscription.activated",
    target: `companion:${input.planId}`,
    amount: input.amount,
    metadata: {
      currency: input.currency,
      cycle: input.cycle,
      reference: input.reference,
      trial: input.trial === true,
    },
  });
}

/**
 * Grants the permanently free Loneliness AI plan. No card, no checkout and no
 * renewal: auto-renewal stays off so the renewal worker never touches it.
 */
export async function activateCompanionFreePlan(uid: string, email: string): Promise<void> {
  const userDoc = await adminGetDoc(`users/${uid}`);
  if (userDoc?.cardVerified !== true) {
    throw new Error(
      "Card verification required: verify a payment card on the website to unlock this free feature tier. Your two signup credits do not require card verification. Once verified, the card is linked to this account and cannot verify another account."
    );
  }
  const existing = await adminGetDoc(`companionSubs/${uid}`);
  if (existing && String(existing.status ?? "free") === "active") return;
  const now = new Date();
  await adminSetDoc(`companionSubs/${uid}`, {
    uid,
    email,
    planId: "companion_free",
    period: "yearly",
    status: "active",
    startedAt: String(existing?.startedAt ?? "") || now.toISOString(),
    expiresAt: new Date(now.getTime() + 100 * 365 * 86_400_000).toISOString(),
    trialing: false,
    autoRenew: false,
    amount: 0,
    currency: "USD",
    paymentFailed: false,
    updatedAt: now.toISOString(),
  });
  // Keep the shared entitlement source in sync so the free feature tier unlocks
  // immediately on both the website and the Android app after card verification.
  await mirrorPremiumEntitlement(uid, "companion", "companion_free");
}

/** Mirrors a legacy premium subscription into the canonical shared app/website entitlement. */
async function mirrorPremiumEntitlement(
  uid: string,
  module: PremiumModule,
  planId: string,
  source: "paystack" | "admin" | "google_play" | "contact_sales" = "paystack",
): Promise<void> {
  const nativePlanIds: Record<string, string> = {
    business_starter: "bizstarter",
    business_basic: "bizbasic",
    business_standard: "bizstandard",
    business_professional: "bizprofessional",
    business_premium: "bizbusiness",
    explorer: "explorer",
    scholar: "learnscholar",
    academy: "learnfamily",
    school: "learnschool",
    companion_basic: "companionbasic",
    companion_plus: "companionplus",
    companion_premium: "companionpremium",
    companion_ultimate: "companionultimate",
  };
  const canonicalModule = module === "education" ? "learning" : module;
  const canonicalPlanId = nativePlanIds[planId] ?? planId;
  let startsAt = new Date().toISOString();
  let expiresAt: string | null = null;

  if (module === "business") {
    const business = await import("./business.server");
    expiresAt = (await business.getAccess(uid)).expiresAt;
  } else if (module === "education") {
    const learning = await import("./learning.server");
    const subscription = await learning.getLearningSubscription(uid);
    startsAt = subscription.startedAt || startsAt;
    expiresAt = subscription.expiresAt || null;
  } else {
    const companion = await adminGetDoc(`companionSubs/${uid}`);
    startsAt = String(companion?.startedAt ?? startsAt);
    expiresAt = String(companion?.expiresAt ?? "") || null;
  }

  if (
    !expiresAt ||
    !Number.isFinite(Date.parse(expiresAt)) ||
    Date.parse(expiresAt) <= Date.now()
  ) {
    throw new Error("The activated plan has no valid access period.");
  }
  const { grantEntitlement } = await import("./entitlements.server");
  await grantEntitlement(uid, {
    planId: canonicalPlanId,
    module: canonicalModule,
    state: "active",
    source,
    startsAt,
    expiresAt,
    includedFeatures: [],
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

  // A free trial must cost nothing: give the card-verification amount straight
  // back once the reusable token is safely stored.
  let refunded = false;
  if (intent.trial && intent.chargeAmount > 0) {
    try {
      const paystack = await import("./paystack.server");
      await paystack.refundTransaction({
        reference: intent.reference,
        amount: intent.chargeAmount,
        currency: intent.currency,
        reason: "3-day free trial — card verification refunded",
      });
      refunded = true;
    } catch (error) {
      console.error("trial verification refund failed");
    }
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
  } else if (intent.module === "companion") {
    await activateCompanion({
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

  await mirrorPremiumEntitlement(intent.uid, intent.module, intent.planId, "paystack");

  await recordReceipt({
    uid: intent.uid,
    email: intent.email,
    module: intent.module,
    planName: intent.planName,
    cycle: intent.cycle,
    // Trials are free: the verification amount is refunded, so history shows 0.
    amount: intent.trial ? TRIAL_CHARGE : intent.chargeAmount,
    currency: intent.currency,
    reference: intent.reference,
    kind: intent.trial ? "verification" : "subscription",
    status: "paid",
  });
  if (intent.trial && intent.chargeAmount > 0 && !refunded) {
    // Refund could not be issued right now; the renewal worker retries it.
    await adminSetDoc(`billingRefunds/${intent.reference}`, {
      uid: intent.uid,
      reference: intent.reference,
      amount: intent.chargeAmount,
      currency: intent.currency,
      status: "pending",
      createdAt: new Date().toISOString(),
    });
  }
  await setIntentStatus(intent.reference, "completed");

  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: intent.uid,
    actorEmail: intent.email,
    action: "billing.intent.fulfilled",
    target: `${intent.module}:${intent.planId}`,
    amount: intent.trial ? TRIAL_CHARGE : intent.chargeAmount,
    metadata: {
      currency: intent.currency,
      cycle: intent.cycle,
      reference: intent.reference,
      trial: intent.trial,
      planAmount: intent.planAmount,
    },
  });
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

/** Adds the derived trial / next-billing dates the Settings panel shows. */
function withDates(sub: MySubscription): MySubscription & {
  trialEndsAt: string | null;
  nextBillingAt: string | null;
} {
  return {
    ...sub,
    trialEndsAt: sub.trialing ? sub.renewsAt : null,
    nextBillingAt: sub.autoRenew ? sub.renewsAt : null,
  };
}

export async function mySubscriptions(uid: string): Promise<Array<ReturnType<typeof withDates>>> {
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

  const companion = await adminGetDoc(`companionSubs/${uid}`);
  if (companion && String(companion.status ?? "free") !== "free") {
    const { companionPlanById } = await import("./companion-catalog");
    const expiresAt = String(companion.expiresAt ?? "");
    const live = expiresAt ? Date.parse(expiresAt) > Date.now() : false;
    out.push({
      module: "companion",
      label: "Loneliness AI",
      planId: String(companion.planId ?? ""),
      planName: companionPlanById(String(companion.planId ?? "")).name,
      cycle: (String(companion.period ?? "monthly") as BillingCycleAny) ?? "monthly",
      status: live ? (companion.trialing === true ? "trialing" : "active") : "expired",
      active: live && String(companion.status) === "active",
      trialing: companion.trialing === true,
      autoRenew: companion.autoRenew !== false,
      amount: Number(companion.amount) || 0,
      currency: String(companion.currency ?? "USD"),
      renewsAt: expiresAt || null,
      paymentFailed: companion.paymentFailed === true,
    });
  }

  return out.map(withDates);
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
    await adminSetDoc(`${module === "companion" ? "companionSubs" : "learningSubs"}/${uid}`, {
      autoRenew: enabled,
      updatedAt: new Date().toISOString(),
    });
  }
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: uid,
    action: "billing.auto_renew.toggle",
    target: `${module}`,
    metadata: { enabled },
  });
}

/** Cancels renewal; paid access continues until the current period ends. */
export async function cancelModule(uid: string, module: PremiumModule): Promise<void> {
  if (module === "business") {
    const business = await import("./business.server");
    await business.cancelSubscription(uid, false);
  } else {
    await adminSetDoc(`${module === "companion" ? "companionSubs" : "learningSubs"}/${uid}`, {
      autoRenew: false,
      cancelledAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: uid,
    action: "billing.subscription.cancelled",
    target: `${module}`,
  });
}

/**
 * Deterministic renewal reference: one reference per (user, module, period end).
 *
 * This is the duplicate-charge guard — if the worker runs twice for the same due
 * period, Paystack rejects the second attempt as a duplicate reference instead
 * of taking the money again.
 */
function renewalReference(uid: string, module: PremiumModule, periodEnd: string): string {
  const stamp = Date.parse(periodEnd) || 0;
  const who = uid
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 10)
    .toUpperCase();
  const letter = module === "business" ? "B" : module === "companion" ? "C" : "E";
  return `RN${letter}${who}${stamp.toString(36).toUpperCase()}`;
}

/* -------------------------------------------------------------------------- */
/* Trial-ending reminders (in-app + email)                                    */
/* -------------------------------------------------------------------------- */

export type BillingReminder = {
  id: string;
  module: PremiumModule;
  title: string;
  body: string;
  createdAt: string;
};

/** Reminders for the signed-in user, newest first. */
export async function listReminders(uid: string, limit = 10): Promise<BillingReminder[]> {
  const rows = await adminQuery({ from: [{ collectionId: "billingReminders" }], limit: 300 });
  return rows
    .filter((r) => String(r.uid ?? "") === uid)
    .map((r) => ({
      id: String(r.id ?? ""),
      module: (String(r.module ?? "business") as PremiumModule) ?? "business",
      title: String(r.title ?? ""),
      body: String(r.body ?? ""),
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

function money(amount: number, currency: string): string {
  return `${currency === "USD" ? "$" : `${currency} `}${amount.toFixed(2)}`;
}

/**
 * Warns every trialing user before their first charge. Each (user, module,
 * stage) reminder is written once — the document id is the idempotency key, so
 * repeated worker runs never re-notify.
 */
export async function runTrialReminders(limit = 200): Promise<{ sent: number }> {
  const now = Date.now();
  let sent = 0;

  const trialing: Array<{ uid: string; module: PremiumModule; expiresAt: string }> = [];
  for (const row of await adminQuery({
    from: [{ collectionId: "businessSubscriptions" }],
    limit,
  })) {
    if (String(row.status ?? "") !== "trialing" || row.autoRenew !== true) continue;
    const expiresAt = String(row.expiresAt ?? "");
    if (expiresAt) {
      trialing.push({ uid: String(row.uid ?? row.id ?? ""), module: "business", expiresAt });
    }
  }
  for (const row of await adminQuery({ from: [{ collectionId: "learningSubs" }], limit })) {
    if (row.trialing !== true || row.autoRenew === false) continue;
    const expiresAt = String(row.expiresAt ?? "");
    if (expiresAt) {
      trialing.push({ uid: String(row.uid ?? row.id ?? ""), module: "education", expiresAt });
    }
  }
  for (const row of await adminQuery({ from: [{ collectionId: "companionSubs" }], limit })) {
    if (row.trialing !== true || row.autoRenew === false) continue;
    const expiresAt = String(row.expiresAt ?? "");
    if (expiresAt) {
      trialing.push({ uid: String(row.uid ?? row.id ?? ""), module: "companion", expiresAt });
    }
  }

  for (const item of trialing) {
    if (!item.uid) continue;
    const endsAt = Date.parse(item.expiresAt);
    if (!Number.isFinite(endsAt) || endsAt <= now) continue;
    const hoursLeft = (endsAt - now) / 3_600_000;
    const stage = REMINDER_STAGES.find((s) => hoursLeft <= s);
    if (!stage) continue;

    const id = `${item.uid}_${item.module}_${stage}`;
    if (await adminGetDoc(`billingReminders/${id}`)) continue;

    const subs = await mySubscriptions(item.uid);
    const sub = subs.find((s) => s.module === item.module);
    if (!sub) continue;
    const pm = await getPaymentMethod(item.uid);
    const when = new Date(endsAt).toLocaleDateString("en-GB", { dateStyle: "medium" });
    const title = `Your ${sub.label} free trial ends in ${stage} hours`;
    const body = pm?.authorizationCode
      ? `On ${when} your trial becomes the ${sub.planName} plan and we charge ${money(sub.amount, sub.currency)} (${sub.cycle}) to your saved ${pm.brand} ···· ${pm.last4}. Turn off auto-renewal or cancel before then in Settings and you will not be charged.`
      : `On ${when} your trial ends. There is no payment method saved, so your premium access will stop unless you add one in Settings.`;

    await adminSetDoc(`billingReminders/${id}`, {
      id,
      uid: item.uid,
      module: item.module,
      stage,
      title,
      body,
      createdAt: new Date(now).toISOString(),
    });

    const { sendBillingEmail } = await import("./billing-email.server");
    await sendBillingEmail({
      to: pm?.email || "",
      subject: title,
      heading: title,
      lines: [body, "No charge has been made during your free trial."],
      idempotencyKey: id,
    });
    sent += 1;
  }

  return { sent };
}

/** Retries any trial verification refund that could not be issued earlier. */
export async function retryPendingRefunds(limit = 100): Promise<{ refunded: number }> {
  const paystack = await import("./paystack.server");
  let refunded = 0;
  for (const row of await adminQuery({ from: [{ collectionId: "billingRefunds" }], limit })) {
    if (String(row.status ?? "") !== "pending") continue;
    const reference = String(row.reference ?? row.id ?? "");
    if (!reference) continue;
    try {
      await paystack.refundTransaction({
        reference,
        amount: Number(row.amount) || undefined,
        currency: String(row.currency ?? "") || undefined,
        reason: "3-day free trial — card verification refunded",
      });
      await adminSetDoc(`billingRefunds/${reference}`, {
        status: "refunded",
        updatedAt: new Date().toISOString(),
      });
      refunded += 1;
    } catch (error) {
      console.error("refund retry failed", reference, error);
    }
  }
  return { refunded };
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

  const due: Array<{ uid: string; module: PremiumModule; periodEnd: string }> = [];

  for (const row of await adminQuery({
    from: [{ collectionId: "businessSubscriptions" }],
    limit,
  })) {
    const expiresAt = String(row.expiresAt ?? "");
    if (row.autoRenew !== true || row.suspended === true) continue;
    if (!expiresAt || Date.parse(expiresAt) > now) continue;
    due.push({ uid: String(row.uid ?? row.id ?? ""), module: "business", periodEnd: expiresAt });
  }
  for (const row of await adminQuery({ from: [{ collectionId: "learningSubs" }], limit })) {
    const expiresAt = String(row.expiresAt ?? "");
    if (row.autoRenew === false || String(row.status ?? "free") === "free") continue;
    if (!expiresAt || Date.parse(expiresAt) > now) continue;
    due.push({ uid: String(row.uid ?? row.id ?? ""), module: "education", periodEnd: expiresAt });
  }
  for (const row of await adminQuery({ from: [{ collectionId: "companionSubs" }], limit })) {
    const expiresAt = String(row.expiresAt ?? "");
    if (row.autoRenew === false || String(row.status ?? "free") === "free") continue;
    if (!expiresAt || Date.parse(expiresAt) > now) continue;
    due.push({ uid: String(row.uid ?? row.id ?? ""), module: "companion", periodEnd: expiresAt });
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

    const reference = renewalReference(item.uid, item.module, item.periodEnd);
    // Duplicate-charge guard: a receipt for this exact period already exists.
    if (await adminGetDoc(`billingReceipts/${reference}-renewal`)) {
      skipped += 1;
      continue;
    }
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
      } else if (item.module === "companion") {
        await activateCompanion({
          uid: item.uid,
          email: pm.email,
          planId: sub.planId,
          cycle: sub.cycle,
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
      await mirrorPremiumEntitlement(item.uid, item.module, sub.planId, "paystack");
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
      const { logAudit } = await import("./audit.server");
      await logAudit({
        actorUid: item.uid,
        actorEmail: pm.email,
        action: "billing.subscription.renewed",
        target: `${item.module}:${sub.planId}`,
        amount: settlement.amount,
        metadata: { currency: settlement.currency, cycle: sub.cycle, reference },
      });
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

/**
 * Records an audit entry for a checkout that failed verification, currency
 * mismatch, or an amount mismatch. Called from the thin client-facing wrapper
 * in billing.functions.ts so every rejected payment leaves a trail.
 */
export async function recordFailedPaymentAudit(input: {
  uid: string;
  email?: string;
  reference: string;
  reason: string;
  module?: PremiumModule;
  amount?: number;
  currency?: string;
}): Promise<void> {
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: input.uid,
    actorEmail: input.email ?? null,
    action: "billing.payment.failed",
    target: input.module ? `${input.module}` : `reference:${input.reference}`,
    amount: input.amount,
    metadata: { reference: input.reference, reason: input.reason, currency: input.currency },
  });
}

/** Premium access is revoked the moment a renewal charge fails. */
export async function revokeForFailedPayment(uid: string, module: PremiumModule): Promise<void> {
  const subscriptionPath =
    module === "business"
      ? `businessSubscriptions/${uid}`
      : `${module === "companion" ? "companionSubs" : "learningSubs"}/${uid}`;
  const existing = await adminGetDoc(subscriptionPath);
  const sourcePlanId = String(
    module === "business" ? (existing?.tierId ?? "") : (existing?.planId ?? ""),
  );
  if (module === "business") {
    await adminSetDoc(subscriptionPath, {
      status: "expired",
      autoRenew: true,
      suspended: true,
      paymentFailed: true,
      updatedAt: new Date().toISOString(),
    });
  } else {
    await adminSetDoc(subscriptionPath, {
      status: "expired",
      paymentFailed: true,
      updatedAt: new Date().toISOString(),
    });
  }
  if (sourcePlanId) {
    const nativePlanIds: Record<string, string> = {
      business_starter: "bizstarter",
      business_basic: "bizbasic",
      business_standard: "bizstandard",
      business_professional: "bizprofessional",
      business_premium: "bizbusiness",
      business_enterprise: "bizenterprise",
      explorer: "explorer",
      scholar: "learnscholar",
      academy: "learnfamily",
      school: "learnschool",
      companion_basic: "companionbasic",
      companion_plus: "companionplus",
      companion_premium: "companionpremium",
      companion_ultimate: "companionultimate",
    };
    const { revokeEntitlement } = await import("./entitlements.server");
    await revokeEntitlement(uid, nativePlanIds[sourcePlanId] ?? sourcePlanId);
  }
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: uid,
    action: "billing.payment.failed",
    target: `${module}`,
    metadata: { reason: "renewal charge failed or no payment method" },
  });
}
