/**
 * RECURRING SUBSCRIPTION ENGINE — server only.
 *
 * One deterministic path for every recurring plan BQ Sqwad AI sells:
 *
 *   browser sends planId  ->  server maps planId to a Paystack Plan Code
 *                         ->  Paystack hosted checkout creates the subscription
 *                         ->  signature-verified webhook activates + renews
 *
 * The browser NEVER sends a price, a currency or a plan code. The amount always
 * comes from src/lib/paystack-plans.ts (kobo integers), and every charge is
 * re-verified against Paystack before anything is unlocked.
 *
 * Firestore documents written here:
 *   plans/{planId}                     mirror of the plan catalogue
 *   subscriptionOrders/{reference}     one pending checkout attempt
 *   subscriptions/{uid}__{planId}      the live subscription state
 *   paystackSubs/{subscriptionCode}    reverse lookup for renewal webhooks
 *   payments/{reference}               revenue feed (also the idempotency lock)
 *   creditTransactions/...             written by the credit ledger
 */
import {
  adminGetDoc,
  adminSetDoc,
  adminQuery,
  adminListDocsPage,
} from "./firebase-admin.server";
import {
  BQ_PLANS,
  INTERVAL_DAYS,
  koboToNaira,
  planById,
  planByPaystackCode,
  sellablePlanById,
  type BqPlan,
  type PaystackInterval,
} from "./paystack-plans";
import type { SubscriptionPeriod } from "./pricing";

export type SubscriptionRecord = {
  id: string;
  uid: string;
  email: string;
  planId: string;
  planName: string;
  module: BqPlan["module"];
  paystackPlanCode: string;
  subscriptionCode?: string;
  status: "active" | "cancelled" | "past_due" | "pending";
  interval: PaystackInterval;
  amountKobo: number;
  currency: "NGN";
  credits: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  nextPaymentDate?: string;
  lastPaymentReference?: string;
  failedPayments: number;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
};

const docId = (uid: string, planId: string) => `${uid}__${planId}`;

/* -------------------------------------------------------------------------- */
/* Plan catalogue mirror                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Mirrors the code catalogue into Firestore `plans` so admin tooling and
 * reporting can read plan names, prices and Paystack codes. The code file stays
 * authoritative — this is a projection, never a source of prices.
 */
export async function syncPlanCatalog(): Promise<{ synced: number }> {
  let synced = 0;
  for (const plan of BQ_PLANS) {
    await adminSetDoc(`plans/${plan.planId}`, {
      planId: plan.planId,
      name: plan.name,
      module: plan.module,
      category: plan.category,
      priceNaira: plan.priceNaira,
      amountKobo: plan.amountKobo,
      currency: plan.currency,
      credits: plan.credits,
      billingInterval: plan.billingInterval,
      description: plan.description,
      paystackPlanCode: plan.paystackPlanCode,
      active: plan.active,
      popular: plan.popular,
      updatedAt: new Date().toISOString(),
    });
    synced += 1;
  }
  return { synced };
}

/* -------------------------------------------------------------------------- */
/* Checkout                                                                   */
/* -------------------------------------------------------------------------- */

function reference(planId: string, uid: string): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `BQSUB-${planId.toUpperCase().replace(/[^A-Z0-9]/g, "")}-${uid.slice(0, 6).toUpperCase()}-${stamp}${rand}`;
}

function safeOrigin(origin: string): string {
  try {
    const url = new URL(origin);
    const localDevelopment =
      (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
      (url.protocol === "http:" || url.protocol === "https:");
    const firstParty =
      url.protocol === "https:" &&
      (url.hostname === "bqsqwadai.com" || url.hostname === "www.bqsqwadai.com");
    if (!localDevelopment && !firstParty) return "";
    return url.origin;
  } catch {
    return "";
  }
}

/**
 * Where the buyer lands after Paystack. Module plans return to /subscribe,
 * which already verifies the reference and then routes the user onward.
 */
function callbackPath(plan: BqPlan): string {
  if (plan.module === "credits") return "/credits";
  return "/subscribe";
}

export async function startRecurringCheckout(input: {
  uid: string;
  email: string;
  planId: string;
  origin: string;
}): Promise<{
  checkoutUrl: string;
  reference: string;
  planId: string;
  planName: string;
  amountNaira: number;
  currency: "NGN";
  interval: PaystackInterval;
  credits: number;
}> {
  // New checkout only: retired consumer plans stay resolvable for renewals
  // and webhooks through planById, but can no longer be bought.
  const plan = sellablePlanById(input.planId);
  if (!plan) throw new Error("That plan is no longer offered. Top up credits to keep using every feature.");

  const origin = safeOrigin(input.origin);
  if (!origin) throw new Error("Invalid return address.");

  const paystack = await import("./paystack.server");
  if (!paystack.paystackConfigured()) {
    throw new paystack.PaystackNotConfiguredError();
  }

  const ref = reference(plan.planId, input.uid);
  const email = input.email || `${input.uid}@bqsqwad.ai`;

  await adminSetDoc(`subscriptionOrders/${ref}`, {
    reference: ref,
    uid: input.uid,
    email,
    planId: plan.planId,
    planName: plan.name,
    module: plan.module,
    paystackPlanCode: plan.paystackPlanCode,
    amountKobo: plan.amountKobo,
    currency: plan.currency,
    credits: plan.credits,
    billingInterval: plan.billingInterval,
    status: "pending",
    createdAt: new Date().toISOString(),
  });

  // `plan` makes Paystack create the recurring subscription and take the amount
  // from the plan itself. We still send the mapped amount so a mismatch between
  // our catalogue and Paystack would be impossible to miss.
  const init = await paystack.initializeTransaction({
    email,
    amount: koboToNaira(plan.amountKobo),
    currency: plan.currency,
    reference: ref,
    plan: plan.paystackPlanCode,
    callbackUrl: `${origin}${callbackPath(plan)}?reference=${ref}`,
    metadata: {
      uid: input.uid,
      planId: plan.planId,
      module: plan.module,
      credits: plan.credits,
      paystackPlanCode: plan.paystackPlanCode,
      recurring: true,
    },
  });

  return {
    checkoutUrl: init.authorization_url,
    reference: ref,
    planId: plan.planId,
    planName: plan.name,
    amountNaira: koboToNaira(plan.amountKobo),
    currency: "NGN",
    interval: plan.billingInterval,
    credits: plan.credits,
  };
}

/* -------------------------------------------------------------------------- */
/* Resolving who paid                                                         */
/* -------------------------------------------------------------------------- */

type Resolved = { uid: string; email: string; plan: BqPlan };

async function uidForEmail(email: string): Promise<string | null> {
  if (!email) return null;
  const rows = await adminQuery({
    from: [{ collectionId: "users" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "email" },
        op: "EQUAL",
        value: { stringValue: email.toLowerCase() },
      },
    },
    limit: 1,
  }).catch(() => []);
  const first = rows[0] as Record<string, unknown> | undefined;
  const uid = first ? String(first["id"] ?? first["uid"] ?? "") : "";
  return uid || null;
}

/**
 * Works out which account and which plan a provider event belongs to, using
 * only trusted server-side sources: our own order record, our own subscription
 * lookup, or the plan code Paystack reports.
 */
async function resolve(event: {
  reference?: string;
  planCode?: string;
  subscriptionCode?: string;
  email?: string;
  metadataUid?: string;
  metadataPlanId?: string;
}): Promise<Resolved | null> {
  if (event.reference) {
    const order = await adminGetDoc(`subscriptionOrders/${event.reference}`).catch(() => null);
    if (order) {
      const plan = planById(String(order["planId"] ?? ""));
      if (plan) {
        return { uid: String(order["uid"] ?? ""), email: String(order["email"] ?? ""), plan };
      }
    }
  }

  if (event.subscriptionCode) {
    const link = await adminGetDoc(`paystackSubs/${event.subscriptionCode}`).catch(() => null);
    if (link) {
      const plan = planById(String(link["planId"] ?? ""));
      if (plan) {
        return { uid: String(link["uid"] ?? ""), email: String(link["email"] ?? ""), plan };
      }
    }
  }

  const plan =
    (event.planCode ? planByPaystackCode(event.planCode) : null) ??
    (event.metadataPlanId ? planById(event.metadataPlanId) : null);
  if (!plan) return null;

  const uid = event.metadataUid || (await uidForEmail(event.email ?? "")) || "";
  if (!uid) return null;
  return { uid, email: event.email ?? "", plan };
}

/* -------------------------------------------------------------------------- */
/* Activation and renewal                                                     */
/* -------------------------------------------------------------------------- */

function periodFor(interval: PaystackInterval): { period: SubscriptionPeriod; days: number } {
  // Credit subscriptions are daily, weekly or monthly only. Annual/quarterly
  // intervals exist only on Business AI plans, which use `days` alone.
  if (interval === "annually") return { period: "monthly", days: INTERVAL_DAYS.annually };
  if (interval === "quarterly") return { period: "monthly", days: INTERVAL_DAYS.quarterly };
  return { period: interval, days: INTERVAL_DAYS[interval] };
}

/** Super-admin migration: mirror existing paid-through Paystack subscriptions. */
export async function backfillActivePaystackEntitlements(): Promise<{
  scanned: number;
  converted: number;
  skipped: number;
  failed: number;
}> {
  const totals = { scanned: 0, converted: 0, skipped: 0, failed: 0 };
  const { grantEntitlement: grantCanonical } = await import("./entitlements.server");
  let pageToken: string | null = null;
  do {
    const page = await adminListDocsPage("subscriptions", 200, pageToken);
    pageToken = page.nextPageToken;
    for (const row of page.rows) {
      totals.scanned += 1;
      const uid = String(row.uid ?? "");
      const planId = String(row.planId ?? "");
      const periodStart = String(row.currentPeriodStart ?? row.createdAt ?? "");
      const periodEnd = String(row.currentPeriodEnd ?? "");
      const status = String(row.status ?? "").toLowerCase();
      const plan = planById(planId);
      if (!uid || !plan || !periodEnd || !Number.isFinite(Date.parse(periodEnd)) ||
          Date.parse(periodEnd) <= Date.now() ||
          !["active", "past_due"].includes(status)) {
        totals.skipped += 1;
        continue;
      }
      try {
        await grantCanonical(uid, {
          planId: plan.planId,
          module: plan.module,
          state: status === "past_due" ? "grace" : "active",
          source: "paystack",
          startsAt: periodStart && Number.isFinite(Date.parse(periodStart))
            ? new Date(periodStart).toISOString()
            : new Date().toISOString(),
          expiresAt: new Date(periodEnd).toISOString(),
          includedFeatures: [],
        });
        totals.converted += 1;
      } catch {
        totals.failed += 1;
      }
    }
  } while (pageToken);
  await adminSetDoc("systemMigrations/paystack_entitlements_v1", {
    ...totals,
    status: totals.failed === 0 ? "completed" : "partial",
    completedAt: new Date().toISOString(),
  });
  return totals;
}

async function writeCanonicalPaystackEntitlement(
  resolved: Resolved,
  state: "active" | "grace" = "active",
  period?: { startsAt?: string; expiresAt?: string },
): Promise<void> {
  const { grantEntitlement: grantCanonical } = await import("./entitlements.server");
  const { plan } = resolved;
  const days = periodFor(plan.billingInterval).days;
  const startsAt = period?.startsAt ? new Date(period.startsAt) : new Date();
  const expiresAt = period?.expiresAt
    ? new Date(period.expiresAt)
    : new Date(startsAt.getTime() + days * 86_400_000);
  // Store the product's canonical module/tier identifiers, not the
  // Paystack checkout SKU. Android and website workspace gates use the same
  // module catalog IDs; provider-specific plan IDs remain in billing records.
  const canonicalModule = plan.module === "education" ? "learning" : plan.module;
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
  const canonicalPlanId =
    nativePlanIds[plan.modulePlanId ?? ""] ?? plan.modulePlanId ?? plan.planId;
  await grantCanonical(resolved.uid, {
    planId: canonicalPlanId,
    module: canonicalModule,
    state,
    source: "paystack",
    startsAt: startsAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    includedFeatures: [],
  });
}

/** Grants whatever the plan unlocks. Called once per verified payment. */
async function grantEntitlement(
  resolved: Resolved,
  ref: string,
  amountNaira: number,
): Promise<void> {
  const { plan, uid, email } = resolved;

  if (plan.module === "credits") {
    const { grantSubscriptionCredits } = await import("./credits.server");
    const { period, days } = periodFor(plan.billingInterval);
    await grantSubscriptionCredits({
      uid,
      credits: plan.credits,
      period,
      days,
      planId: plan.planId,
      amount: amountNaira,
      currency: plan.currency,
      reference: ref,
    });
    await writeCanonicalPaystackEntitlement(resolved);
    return;
  }

  const cycle = plan.moduleCycle ?? "monthly";
  const modulePlanId = plan.modulePlanId ?? plan.planId;

  if (plan.module === "business") {
    const business = await import("./business.server");
    const pricing = await business.getBusinessPricing();
    const tier = pricing.tiers.find((t) => t.id === modulePlanId);
    await business.activateSubscription({
      uid,
      email,
      tierId: modulePlanId,
      tierName: tier?.name ?? plan.name,
      cycle: cycle === "yearly" ? "yearly" : "monthly",
      amount: amountNaira,
      currency: plan.currency,
      reference: ref,
      autoRenew: true,
    });
    await writeCanonicalPaystackEntitlement(resolved);
    return;
  }

  const billing = await import("./billing.server");
  if (plan.module === "education") {
    await billing.activateEducation({
      uid,
      email,
      planId: modulePlanId,
      cycle,
      amount: amountNaira,
      currency: plan.currency,
      reference: ref,
      autoRenew: true,
    });
    await writeCanonicalPaystackEntitlement(resolved);
    return;
  }

  await billing.activateCompanion({
    uid,
    email,
    planId: modulePlanId,
    cycle,
    amount: amountNaira,
    currency: plan.currency,
    reference: ref,
    autoRenew: true,
  });
  await writeCanonicalPaystackEntitlement(resolved);
}

async function upsertSubscription(
  resolved: Resolved,
  patch: Partial<SubscriptionRecord>,
): Promise<void> {
  const { plan, uid, email } = resolved;
  const id = docId(uid, plan.planId);
  const existing = await adminGetDoc(`subscriptions/${id}`).catch(() => null);
  const now = new Date().toISOString();
  await adminSetDoc(`subscriptions/${id}`, {
    id,
    uid,
    email,
    planId: plan.planId,
    planName: plan.name,
    module: plan.module,
    paystackPlanCode: plan.paystackPlanCode,
    interval: plan.billingInterval,
    amountKobo: plan.amountKobo,
    currency: plan.currency,
    credits: plan.credits,
    createdAt: String(existing?.["createdAt"] ?? "") || now,
    failedPayments: Number(existing?.["failedPayments"] ?? 0),
    cancelAtPeriodEnd: existing?.["cancelAtPeriodEnd"] === true,
    ...patch,
    updatedAt: now,
  });
}

/**
 * Handles a verified `charge.success` for a recurring plan — first payment and
 * every renewal. Idempotent: `payments/{reference}` is the lock, so a replayed
 * webhook can never grant twice.
 */
export async function handleRecurringCharge(input: {
  reference: string;
  amountKobo: number;
  currency: string;
  planCode?: string;
  subscriptionCode?: string;
  email?: string;
  metadata?: Record<string, unknown>;
  channel?: string;
  authorization?: { authorization_code?: string; card_type?: string; last4?: string; signature?: string };
}): Promise<{ handled: boolean; reason?: string }> {
  const meta = input.metadata ?? {};
  const resolved = await resolve({
    reference: input.reference,
    planCode: input.planCode,
    subscriptionCode: input.subscriptionCode,
    email: input.email,
    metadataUid: typeof meta["uid"] === "string" ? (meta["uid"] as string) : undefined,
    metadataPlanId: typeof meta["planId"] === "string" ? (meta["planId"] as string) : undefined,
  });
  if (!resolved) return { handled: false, reason: "unmapped" };
  const { plan } = resolved;

  if (input.currency.toUpperCase() !== plan.currency) {
    await adminSetDoc(`subscriptionOrders/${input.reference}`, { status: "failed" }).catch(
      () => undefined,
    );
    return { handled: false, reason: "currency mismatch" };
  }
  // Allow a 1 kobo rounding tolerance only; never accept an underpayment.
  if (input.amountKobo + 1 < plan.amountKobo) {
    await adminSetDoc(`subscriptionOrders/${input.reference}`, { status: "failed" }).catch(
      () => undefined,
    );
    return { handled: false, reason: "amount mismatch" };
  }

  // Idempotency lock.
  const already = await adminGetDoc(`payments/${input.reference}`).catch(() => null);
  if (already) return { handled: true, reason: "already processed" };
  const amountNaira = koboToNaira(input.amountKobo);
  if (input.authorization?.authorization_code) {
    const { savePaymentMethod } = await import("./billing.server");
    await savePaymentMethod(resolved.uid, {
      authorizationCode: input.authorization.authorization_code,
      brand: input.authorization.card_type,
      last4: input.authorization.last4,
      email: resolved.email,
    });
    await adminSetDoc(`users/${resolved.uid}`, {
      cardVerified: true,
      cardVerifiedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }
  await adminSetDoc(`payments/${input.reference}`, {
    reference: input.reference,
    uid: resolved.uid,
    email: resolved.email,
    planId: plan.planId,
    planName: plan.name,
    module: plan.module,
    kind: "subscription",
    recurring: true,
    amount: amountNaira,
    amountKobo: input.amountKobo,
    currency: plan.currency,
    channel: input.channel ?? "",
    subscriptionCode: input.subscriptionCode ?? "",
    createdAt: new Date().toISOString(),
  });

  try {
    await grantEntitlement(resolved, input.reference, amountNaira);
  } catch (error) {
    // Release the lock so a webhook retry can deliver the entitlement.
    await adminSetDoc(`payments/${input.reference}`, { failed: true }).catch(() => undefined);
    throw error;
  }

  const days = periodFor(plan.billingInterval).days;
  const start = new Date();
  await upsertSubscription(resolved, {
    status: "active",
    failedPayments: 0,
    lastPaymentReference: input.reference,
    currentPeriodStart: start.toISOString(),
    currentPeriodEnd: new Date(start.getTime() + days * 86_400_000).toISOString(),
    ...(input.subscriptionCode ? { subscriptionCode: input.subscriptionCode } : {}),
  });

  await adminSetDoc(`subscriptionOrders/${input.reference}`, {
    status: "completed",
    fulfilledAt: new Date().toISOString(),
  }).catch(() => undefined);

  try {
    const { rewardFirstPayment } = await import("./referrals.server");
    await rewardFirstPayment(resolved.uid);
    const { recordSubscribedReferral } = await import("./referral-program.server");
    await recordSubscribedReferral({
      inviteeUid: resolved.uid,
      planId: plan.planId,
      reference: input.reference,
    });
  } catch {
    /* referral rewards must never block fulfilment */
  }

  return { handled: true };
}

/** `subscription.create`: stores the codes we need to renew and to cancel. */
export async function handleSubscriptionCreate(input: {
  subscriptionCode: string;
  emailToken?: string;
  planCode?: string;
  email?: string;
  nextPaymentDate?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<{ handled: boolean }> {
  const meta = input.metadata ?? {};
  const resolved = await resolve({
    planCode: input.planCode,
    subscriptionCode: input.subscriptionCode,
    email: input.email,
    metadataUid: typeof meta["uid"] === "string" ? (meta["uid"] as string) : undefined,
    metadataPlanId: typeof meta["planId"] === "string" ? (meta["planId"] as string) : undefined,
  });
  if (!resolved) return { handled: false };

  await adminSetDoc(`paystackSubs/${input.subscriptionCode}`, {
    subscriptionCode: input.subscriptionCode,
    emailToken: input.emailToken ?? "",
    uid: resolved.uid,
    email: resolved.email,
    planId: resolved.plan.planId,
    createdAt: new Date().toISOString(),
  });

  await upsertSubscription(resolved, {
    subscriptionCode: input.subscriptionCode,
    ...(input.emailToken ? { emailToken: input.emailToken } : {}),
    ...(input.nextPaymentDate ? { nextPaymentDate: input.nextPaymentDate } : {}),
  } as Partial<SubscriptionRecord>);
  return { handled: true };
}

/** `subscription.not_renew` / `subscription.disable`: stop future charges. */
export async function handleSubscriptionDisable(input: {
  subscriptionCode: string;
  planCode?: string;
  email?: string;
  status?: string;
}): Promise<{ handled: boolean }> {
  const resolved = await resolve({
    subscriptionCode: input.subscriptionCode,
    planCode: input.planCode,
    email: input.email,
  });
  if (!resolved) return { handled: false };
  // Access is NOT revoked here: the user keeps what they paid for until the
  // current period ends. Only renewal stops.
  await upsertSubscription(resolved, {
    cancelAtPeriodEnd: true,
    status: input.status === "complete" ? "cancelled" : "cancelled",
  });
  return { handled: true };
}

/** `invoice.payment_failed`: mark past due, alert, keep access until period end. */
export async function handleInvoiceFailed(input: {
  subscriptionCode?: string;
  planCode?: string;
  email?: string;
  reference?: string;
}): Promise<{ handled: boolean }> {
  const resolved = await resolve({
    subscriptionCode: input.subscriptionCode,
    planCode: input.planCode,
    email: input.email,
    reference: input.reference,
  });
  if (!resolved) return { handled: false };

  const id = docId(resolved.uid, resolved.plan.planId);
  const existing = await adminGetDoc(`subscriptions/${id}`).catch(() => null);
  const failures = Number(existing?.["failedPayments"] ?? 0) + 1;
  await upsertSubscription(resolved, { status: "past_due", failedPayments: failures });

  // A failed renewal moves the canonical plan to grace only through the
  // already-paid period. It must never extend access by starting a new period.
  const periodStart = String(existing?.["currentPeriodStart"] ?? "");
  const periodEnd = String(existing?.["currentPeriodEnd"] ?? "");
  if (periodEnd && Date.parse(periodEnd) > Date.now()) {
    await writeCanonicalPaystackEntitlement(resolved, "grace", {
      ...(periodStart ? { startsAt: periodStart } : {}),
      expiresAt: periodEnd,
    });
  } else {
    const { revokeEntitlement: revokeCanonical } = await import("./entitlements.server");
    await revokeCanonical(resolved.uid, resolved.plan.planId);
  }

  try {
    const { recordIncident } = await import("./monitoring.server");
    await recordIncident({
      source: "payments",
      severity: failures >= 3 ? "critical" : "warning",
      message: `Renewal payment failed for ${resolved.plan.name} (attempt ${failures}).`,
      context: { uid: resolved.uid, planId: resolved.plan.planId },
    });
  } catch {
    /* monitoring must never block webhook processing */
  }
  return { handled: true };
}

/* -------------------------------------------------------------------------- */
/* Reads and cancellation                                                     */
/* -------------------------------------------------------------------------- */

function mapSubscription(row: Record<string, unknown>): SubscriptionRecord {
  return {
    id: String(row["id"] ?? ""),
    uid: String(row["uid"] ?? ""),
    email: String(row["email"] ?? ""),
    planId: String(row["planId"] ?? ""),
    planName: String(row["planName"] ?? ""),
    module: String(row["module"] ?? "credits") as BqPlan["module"],
    paystackPlanCode: String(row["paystackPlanCode"] ?? ""),
    subscriptionCode: String(row["subscriptionCode"] ?? "") || undefined,
    status: String(row["status"] ?? "pending") as SubscriptionRecord["status"],
    interval: String(row["interval"] ?? "monthly") as PaystackInterval,
    amountKobo: Number(row["amountKobo"]) || 0,
    currency: "NGN",
    credits: Number(row["credits"]) || 0,
    currentPeriodStart: String(row["currentPeriodStart"] ?? ""),
    currentPeriodEnd: String(row["currentPeriodEnd"] ?? ""),
    nextPaymentDate: String(row["nextPaymentDate"] ?? "") || undefined,
    lastPaymentReference: String(row["lastPaymentReference"] ?? "") || undefined,
    failedPayments: Number(row["failedPayments"]) || 0,
    cancelAtPeriodEnd: row["cancelAtPeriodEnd"] === true,
    createdAt: String(row["createdAt"] ?? ""),
    updatedAt: String(row["updatedAt"] ?? ""),
  };
}

export async function listMySubscriptions(uid: string): Promise<SubscriptionRecord[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "subscriptions" }],
    where: {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
    },
    limit: 50,
  }).catch(() => []);
  return rows
    .map((r) => mapSubscription(r as Record<string, unknown>))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Turns off auto-renewal with Paystack. Paid-for access runs to period end. */
export async function cancelSubscription(
  uid: string,
  planId: string,
): Promise<{ ok: boolean; message: string }> {
  const id = docId(uid, planId);
  const row = await adminGetDoc(`subscriptions/${id}`);
  if (!row || String(row["uid"] ?? "") !== uid) throw new Error("Subscription not found.");

  const code = String(row["subscriptionCode"] ?? "");
  const token = String(row["emailToken"] ?? "");
  if (code && token) {
    const paystack = await import("./paystack.server");
    await paystack.disableSubscription(code, token);
  }
  await adminSetDoc(`subscriptions/${id}`, {
    cancelAtPeriodEnd: true,
    status: "cancelled",
    updatedAt: new Date().toISOString(),
  });
  return {
    ok: true,
    message: "Auto-renewal is off. You keep access until the end of the period you paid for.",
  };
}

/** Confirms a return-from-checkout reference, delivering it if the webhook is late. */
export async function confirmRecurringReference(
  uid: string,
  ref: string,
): Promise<{ status: "completed" | "pending" | "failed"; planName: string }> {
  const order = await adminGetDoc(`subscriptionOrders/${ref}`);
  if (!order) throw new Error("We could not find that order.");
  if (String(order["uid"] ?? "") !== uid) throw new Error("This order belongs to another account.");
  const planName = String(order["planName"] ?? "your plan");

  if (String(order["status"] ?? "") === "completed") return { status: "completed", planName };

  const paystack = await import("./paystack.server");
  const verified = await paystack.verifyTransaction(ref);
  if (verified.status !== "success") {
    await adminSetDoc(`subscriptionOrders/${ref}`, { status: "failed" });
    return { status: "failed", planName };
  }

  const metadata =
    typeof verified.metadata === "object" && verified.metadata
      ? (verified.metadata as Record<string, unknown>)
      : {};
  const result = await handleRecurringCharge({
    reference: ref,
    amountKobo: verified.amount,
    currency: verified.currency,
    email: verified.customer?.email,
    metadata,
    ...(verified.channel ? { channel: verified.channel } : {}),
    ...(verified.authorization ? { authorization: verified.authorization } : {}),
  });
  return { status: result.handled ? "completed" : "failed", planName };
}
