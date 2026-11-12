/**
 * Server-side credit engine.
 *
 * Firestore collections
 *  - users/{uid}               credits, subCredits, trialCredits, dailyFreeCredits, expiries and plan
 *  - config/pricing            live pricing catalogue (admin editable)
 *  - creditTransactions/{id}   every spend / grant / purchase / refund
 *  - purchases/{id}            purchase records (packages + subscriptions)
 *  - dailyUsage/{uid}_{date}   free daily allowance counters
 *  - cameraSessions/{id}       live camera sessions and credits spent
 */
import { z } from "zod";
import {
  adminDeleteDoc,
  adminGetDoc,
  adminQuery,
  adminSetDoc,
  adminUpdateAtomic,
  adminAtomicDocuments,
  ADMIN_EMAILS,
} from "@/lib/firebase-admin.server";
import {
  DEFAULT_PRICING,
  DEFAULT_CAMERA,
  PERIOD_DAYS,
  SUBSCRIPTION_PERIODS,
  type DailyLimits,
  type PricingConfig,
  type SubscriptionPeriod,
} from "@/lib/pricing";
import { normalisePolicy, type CameraQualityPolicy } from "@/lib/camera-quality";

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

/* -------------------------------------------------------------------------- */
/* Pricing configuration                                                       */
/* -------------------------------------------------------------------------- */

let pricingCache: { value: PricingConfig; at: number } | null = null;
// Kept short so administrator pricing edits reach every server instance almost
// immediately (each isolate keeps its own cache).
const PRICING_TTL = 5_000;

export async function getPricing(force = false): Promise<PricingConfig> {
  if (!force && pricingCache && Date.now() - pricingCache.at < PRICING_TTL) {
    return pricingCache.value;
  }
  let value = DEFAULT_PRICING;
  try {
    const doc = await adminGetDoc("config/pricing");
    if (doc?.json && typeof doc.json === "string") {
      const parsed = JSON.parse(doc.json) as Partial<PricingConfig>;
      value = { ...DEFAULT_PRICING, ...parsed };
      // Quality tiers were added later — merge stored overrides over defaults.
      value = {
        ...value,
        quality: {
          ...DEFAULT_PRICING.quality,
          ...(parsed.quality ?? {}),
        },
      };
      // Live Camera is priced solely by `quality.camera`. Drop any legacy
      // stored per-second rate so an old value can never win over it.
      value = {
        ...value,
        camera: {
          maxSessionMinutes: value.camera?.maxSessionMinutes ?? DEFAULT_CAMERA.maxSessionMinutes,
          enabled: value.camera?.enabled ?? DEFAULT_CAMERA.enabled,
        },
        features: (value.features ?? []).filter((f) => f.id !== "live-camera"),
      };
      // Only the known one-time add-on IDs and subscription matrix can be sold.
      // Admin configuration may adjust names, prices and enabled state, but may
      // not introduce arbitrary credit quantities or resurrect retired products.
      const storedPackages = (value.packages ?? []).filter((pack) =>
        DEFAULT_PRICING.packages.some((known) => known.id === pack.id),
      );
      const stored = (value.subscriptions ?? []).filter((s) =>
        SUBSCRIPTION_PERIODS.includes(s.period),
      );
      value = {
        ...value,
        packages: DEFAULT_PRICING.packages.map((pack) => {
          const override = storedPackages.find((p) => p.id === pack.id);
          return override
            ? { ...pack, name: override.name, price: override.price, enabled: override.enabled, validityDays: 0 }
            : pack;
        }),
        subscriptions: DEFAULT_PRICING.subscriptions.map((plan) => {
          const override = stored.find((s) => s.tier === plan.tier && s.period === plan.period);
          return override
            ? { ...plan, name: override.name, price: override.price, enabled: override.enabled, includedFeatures: override.includedFeatures ?? [] }
            : plan;
        }),
        promotions: (value.promotions ?? []).map((promo) => ({
          id: promo.id,
          code: promo.code,
          discountPercent: promo.discountPercent,
          enabled: promo.enabled,
          ...(promo.expiresAt ? { expiresAt: promo.expiresAt } : {}),
        })),
      };
      // Smart Camera policy was added later — always normalise stored values so
      // a partial or hand-edited document can never widen the guard rails.
      value = { ...value, cameraQuality: normalisePolicy(parsed.cameraQuality) };
      // Daily free chat requests: default if missing or invalid.
      value = {
        ...value,
        dailyLimits: {
          ...DEFAULT_PRICING.dailyLimits,
          ...(parsed.dailyLimits ?? {}),
        },
      };
    }
  } catch (error) {
    console.error("getPricing failed, using defaults");
  }
  value = { ...value, cameraQuality: normalisePolicy(value.cameraQuality) };
  // Generation credit costs were added later. Always normalise so a partial or
  // hand-edited document can never make a generator free or unpriced.
  const { normaliseGenerationPricing } = await import("./generation-pricing");
  value = { ...value, generation: normaliseGenerationPricing(value.generation) };
  pricingCache = { value, at: Date.now() };
  return value;
}

/** Live Smart Camera policy — the single server-side source of truth. */
export async function getCameraQualityPolicy(): Promise<CameraQualityPolicy> {
  return normalisePolicy((await getPricing()).cameraQuality);
}

export async function savePricing(next: PricingConfig): Promise<PricingConfig> {
  const value: PricingConfig = { ...next, updatedAt: new Date().toISOString() };
  await adminSetDoc("config/pricing", { json: JSON.stringify(value), updatedAt: new Date() });
  pricingCache = { value, at: Date.now() };
  return value;
}

/* -------------------------------------------------------------------------- */
/* Balances                                                                    */
/* -------------------------------------------------------------------------- */

export type CreditBalance = {
  permanent: number;
  subscription: number;
  trial: number;
  daily: number;
  total: number;
  subscriptionExpiresAt: string | null;
  trialExpiresAt: string | null;
  dailyDate: string;
  dailyFreeCreditsTimeZone: string;
  dailyFreeCreditsRenewalTime: string;
  plan: string;
};

type UserDoc = Record<string, unknown>;

/** Unlimited allowance so the administrator can test every paid feature. */
export const ADMIN_CREDITS = 999_999_999;

/**
 * Credits are fractional. Everything that moves credits rounds to 4 decimal
 * places so a request can honestly cost 0.004 credits instead of being forced
 * up to a whole one.
 */
export function roundCredits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10_000_000) / 10_000_000;
}

/**
 * Retired. BQ Sqwad AI grants no welcome, promotional or bonus credits: the
 * free tier is the server-controlled daily free AI request allowance, and every
 * credit belongs to an active subscription plan.
 */
export const SIGNUP_BONUS_CREDITS = 0;

function isAdminProfile(profile: UserDoc | null): boolean {
  if (!profile) return false;
  const email = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
  return email.length > 0 && ADMIN_EMAILS.includes(email);
}

const DEFAULT_FREE_CREDIT_TIME_ZONE = "Africa/Lagos";

function dailyCreditDateKey(now: Date, timeZone: string, renewalTime: string): string {
  const format = (zone: string) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now);
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
    let year = Number(part("year")), month = Number(part("month")), day = Number(part("day"));
    const localMinutes = Number(part("hour")) * 60 + Number(part("minute"));
    const match = /^(\d{1,2}):(\d{2})$/.exec(renewalTime || "00:00");
    const renewalMinutes = match ? Math.min(1439, Number(match[1]) * 60 + Number(match[2])) : 0;
    if (localMinutes < renewalMinutes) {
      const previous = new Date(Date.UTC(year, month - 1, day) - 86_400_000);
      year = previous.getUTCFullYear();
      month = previous.getUTCMonth() + 1;
      day = previous.getUTCDate();
    }
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  };
  try { return format(timeZone || DEFAULT_FREE_CREDIT_TIME_ZONE); }
  catch { return format(DEFAULT_FREE_CREDIT_TIME_ZONE); }
}

function readBalance(profile: UserDoc | null): CreditBalance {
  if (isAdminProfile(profile)) {
    return {
      permanent: ADMIN_CREDITS, subscription: 0, trial: 0, daily: 0,
      total: ADMIN_CREDITS, subscriptionExpiresAt: null, trialExpiresAt: null,
      dailyDate: "", dailyFreeCreditsTimeZone: DEFAULT_FREE_CREDIT_TIME_ZONE,
      dailyFreeCreditsRenewalTime: "00:00", plan: "admin",
    };
  }
  const now = Date.now();
  const permanent = Math.max(0, Number(profile?.credits) || 0);
  const expiresAt = typeof profile?.subExpiresAt === "string" ? profile.subExpiresAt : null;
  const live = expiresAt ? Date.parse(expiresAt) > now : false;
  const subscription = live ? Math.max(0, Number(profile?.subCredits) || 0) : 0;
  // Historical trial fields remain stored, but are not spendable.
  const trial = 0;
  const zone = String(profile?.dailyFreeCreditsTimeZone || DEFAULT_FREE_CREDIT_TIME_ZONE);
  const renewalTime = String(profile?.dailyFreeCreditsRenewalTime || "00:00");
  const dailyDate = String(profile?.dailyFreeCreditsDate || "");
  const today = dailyCreditDateKey(new Date(now), zone, renewalTime);
  const daily = dailyDate === today ? Math.max(0, Number(profile?.dailyFreeCredits) || 0) : 0;
  return {
    permanent, subscription, trial, daily,
    total: permanent + subscription + trial + daily,
    subscriptionExpiresAt: live ? expiresAt : null,
    trialExpiresAt: null,
    dailyDate, dailyFreeCreditsTimeZone: zone,
    dailyFreeCreditsRenewalTime: renewalTime,
    plan: String(profile?.subscriptionPlan ?? "free"),
  };
}
/** One date-scoped allowance shared with the native account, never a trial grant. */
async function ensureSharedAllowances(uid: string): Promise<void> {
  const [config, profile] = await Promise.all([
    adminGetDoc("adminAdvancedOptions/daily_free_credits_config"), adminGetDoc(`users/${uid}`),
  ]);
  if (!profile) throw new Error("Account not found.");
  const enabled = config == null || config.enabled === true;
  let hasPaidHistory = profile.hasEverPurchasedCredits === true || profile.hasEverSubscribed === true ||
    (String(profile.subscriptionPlan || "free").toLowerCase() !== "free" && String(profile.subscriptionPlan || "").length > 0);
  let historyChecked = hasPaidHistory || profile.dailyFreeCreditsEligibilityChecked === true;
  if (!hasPaidHistory && !historyChecked) {
    try {
      const [purchases, playPurchases] = await Promise.all([
        adminQuery({ from: [{ collectionId: "purchases" }], where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } }, limit: 20 }),
        adminQuery({ from: [{ collectionId: "playPurchases" }], where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } }, limit: 20 }),
      ]);
      hasPaidHistory = purchases.some((p) => p.status === "completed" && ["package", "subscription"].includes(String(p.kind || ""))) ||
        playPurchases.some((p) => p.verified === true && ["inapp", "subs"].includes(String(p.productType || "")));
      historyChecked = true;
    } catch { /* Legacy purchase history may not be indexed; current paid markers remain authoritative. */ }
  }
  const zone = String(config?.timeZone || profile.dailyFreeCreditsTimeZone || DEFAULT_FREE_CREDIT_TIME_ZONE);
  const renewal = String(config?.renewalTime || profile.dailyFreeCreditsRenewalTime || "00:00");
  const now = new Date();
  const today = dailyCreditDateKey(now, zone, renewal);
  await adminUpdateAtomic(`users/${uid}`, current => {
    if (!current) throw new Error("Account not found.");
    const reset = String(current.dailyFreeCreditsDate || "") !== today;
    // A timezone edit alone must never replenish a spent allowance.
    const configuredCredits = Number(config?.credits ?? 1);
    const grantAmount = Number.isFinite(configuredCredits) ? Math.min(1, Math.max(0, configuredCredits)) : 1;
    const everPaid = current.hasEverPurchasedCredits === true || current.hasEverSubscribed === true ||
      (String(current.subscriptionPlan || "free").toLowerCase() !== "free" && String(current.subscriptionPlan || "").length > 0);
    const eligible = historyChecked && !hasPaidHistory && !everPaid;
    const daily = enabled && eligible ? (reset ? grantAmount : Math.min(grantAmount, Math.max(0, Number(current.dailyFreeCredits) || 0))) : 0;
    return { patch: { ...(hasPaidHistory ? { hasEverPurchasedCredits: true } : {}), dailyFreeCreditsEligibilityChecked: historyChecked, dailyFreeCredits: daily, dailyFreeCreditsDate: today,
      dailyFreeCreditsTimeZone: zone, dailyFreeCreditsRenewalTime: renewal,
      ...(reset && enabled ? { dailyFreeCreditsGrantedAt: now.toISOString() } : {}) }, result: true };
  });
}

export async function getBalance(uid: string): Promise<CreditBalance> {
  // Match the Worker /credits endpoint: refresh date-scoped daily and
  // configured trial allowances before returning the shared balance.
  await ensureSharedAllowances(uid);
  const profile = await adminGetDoc(`users/${uid}`);
  return readBalance(profile);
}

/**
 * Authoritatively deduct credits for a feature, ensuring the user has a
 * sufficient balance first.
 *
 * This is the ONLY way a client-triggered AI operation should move credits.
 */
export async function verifyCredits(input: {
  uid: string;
  feature: string;
  credits: number;
  note: string;
  requestId?: string;
}): Promise<{ success: boolean; balanceAfter: number }> {
  // Authoritative balance check and deduction before starting any AI operation.
  // Validation lives inside spendCredits.
  const result = await spendCredits({
    uid: input.uid,
    feature: input.feature,
    credits: input.credits,
    note: input.note,
    requestId: input.requestId,
  });
  return { success: true, balanceAfter: result.total };
}

/**
 * No-op, kept so existing call sites stay valid.
 *
 * Bonus / welcome credits do not exist in BQ Sqwad AI. Accounts without a
 * subscription use the server-controlled daily free AI request allowance, and
 * accounts already holding historical grants keep them untouched.
 */
export async function ensureSignupBonus(_uid: string): Promise<void> {
  return;
}

/**
 * Every reason credits can move. `spend`/`grant`/`remove` are the historical
 * names kept so existing records still read correctly; the rest describe the
 * business event precisely so the ledger can be audited without guesswork.
 */
export const LEDGER_TYPES = [
  "spend",
  "usage",
  "grant",
  "purchase",
  "subscription",
  "referral_reward",
  "promotional_credit",
  "refund",
  "expire",
  "remove",
  "admin_grant",
  "admin_adjustment",
  "admin_reversal",
] as const;

export type LedgerType = (typeof LEDGER_TYPES)[number];

export type LedgerEntry = {
  id: string;
  uid: string;
  type: LedgerType;
  feature: string;
  credits: number;
  balanceAfter: number;
  amount?: number;
  currency?: string;
  reference?: string;
  note?: string;
  /** Mandatory human reason for every administrator-initiated movement. */
  reason?: string;
  /** Who performed an administrator action (never client supplied). */
  adminUid?: string;
  adminEmail?: string;
  /** Links a reversal/correction back to the entry it acts on. */
  relatedTransactionId?: string;
  /** Set on the original entry once it has been reversed. */
  reversed?: boolean;
  reversedBy?: string;
  reversedAt?: string;
  metadata?: string;
  requestId?: string;
  createdAt: string;
};

type LedgerInput = Omit<LedgerEntry, "id" | "createdAt"> & {
  /** Caller-supplied id, so a caller can reference the entry it just wrote. */
  ledgerId?: string;
};

/**
 * Append one credit-movement record. Ledger writes are append-only: ids are
 * unique per movement and existing entries are never rewritten except to mark
 * them reversed (which itself creates a second, opposite entry).
 */
async function writeLedger(entry: LedgerInput): Promise<string> {
  const { ledgerId, ...rest } = entry;
  const id = ledgerId ?? newId();
  const path = `creditTransactions/${id}`;
  const data = {
    ...rest,
    source: "web",
    platform: "web",
    createdAt: new Date().toISOString(),
  };
  return adminAtomicDocuments<string>([path], (docs) => {
    const existing = docs[path];
    if (existing) {
      const sameMovement =
        String(existing.uid ?? "") === String(entry.uid ?? "") &&
        String(existing.type ?? "") === String(entry.type ?? "") &&
        Number(existing.credits ?? 0) === Number(entry.credits ?? 0) &&
        String(existing.requestId ?? "") === String(entry.requestId ?? "") &&
        String(existing.feature ?? "") === String(entry.feature ?? "");
      if (sameMovement) return { patches: {}, result: id };
      throw new Error("credit_ledger_id_conflict");
    }
    return { patches: { [path]: data as never }, result: id };
  });
}

export async function getTransaction(id: string): Promise<LedgerEntry | null> {
  const doc = await adminGetDoc(`creditTransactions/${id}`);
  if (!doc) return null;
  return mapLedger({ ...doc, id });
}

/* -------------------------------------------------------------------------- */
/* Admin Test Mode and provider cost tracking                                  */
/* -------------------------------------------------------------------------- */

export type AdminTestMode = {
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
};

let testModeCache: { value: AdminTestMode; at: number } | null = null;

/**
 * Admin Test Mode lets the administrator exercise every paid feature without
 * credits being deducted. It lives in Firestore (`config/adminTestMode`) so it
 * is server-authoritative — a browser can neither read nor set it directly.
 */
export async function getAdminTestMode(): Promise<AdminTestMode> {
  if (testModeCache && Date.now() - testModeCache.at < 5_000) return testModeCache.value;
  let value: AdminTestMode = { enabled: false, updatedAt: null, updatedBy: null };
  try {
    const doc = await adminGetDoc("config/adminTestMode");
    if (doc) {
      value = {
        enabled: doc.enabled === true,
        updatedAt: doc.updatedAt ? String(doc.updatedAt) : null,
        updatedBy: doc.updatedBy ? String(doc.updatedBy) : null,
      };
    }
  } catch (error) {
    console.error("getAdminTestMode failed", error);
  }
  testModeCache = { value, at: Date.now() };
  return value;
}

export async function setAdminTestMode(
  enabled: boolean,
  actor: { uid: string; email?: string | null },
): Promise<AdminTestMode> {
  const value: AdminTestMode = {
    enabled,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.email ?? actor.uid,
  };
  await adminSetDoc("config/adminTestMode", value);
  testModeCache = { value, at: Date.now() };
  const { logAudit } = await import("@/lib/audit.server");
  await logAudit({
    actorUid: actor.uid,
    actorEmail: actor.email ?? null,
    action: enabled ? "admin.test_mode_on" : "admin.test_mode_off",
    target: "config/adminTestMode",
  });
  return value;
}

export type ProviderCost = {
  id: string;
  uid: string;
  feature: string;
  creditsWaived: number;
  testMode: boolean;
  note?: string;
  createdAt: string;
};

/**
 * Records real AI/provider usage that was NOT charged in credits (admin
 * bypass). Cost visibility must never depend on whether a credit moved.
 */
export async function recordProviderCost(input: {
  uid: string;
  feature: string;
  creditsWaived: number;
  testMode: boolean;
  note?: string;
}): Promise<void> {
  try {
    await adminSetDoc(`providerCosts/${newId()}`, {
      uid: input.uid,
      feature: input.feature,
      creditsWaived: Math.max(0, Math.round(input.creditsWaived)),
      testMode: input.testMode,
      note: input.note ?? "",
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("recordProviderCost failed", error);
  }
}

export async function listProviderCosts(limit = 200): Promise<ProviderCost[]> {
  const rows = await adminQuery({ from: [{ collectionId: "providerCosts" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      feature: String(r.feature ?? ""),
      creditsWaived: Number(r.creditsWaived) || 0,
      testMode: r.testMode === true,
      note: r.note ? String(r.note) : undefined,
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* -------------------------------------------------------------------------- */
/* Administrator user lookup                                                   */
/* -------------------------------------------------------------------------- */

export type AdminUserSummary = {
  uid: string;
  userId: string;
  email: string;
  fullName: string;
  subscriptionPlan: string;
  suspended: boolean;
  credits: number;
  subCredits: number;
  createdAt: string;
};

function mapUserSummary(r: Record<string, unknown>, uid?: string): AdminUserSummary {
  return {
    uid: String(uid ?? r.id ?? r.uid ?? ""),
    userId: String(r.userId ?? ""),
    email: String(r.email ?? ""),
    fullName: String(r.fullName ?? ""),
    subscriptionPlan: String(r.subscriptionPlan ?? "free"),
    suspended: r.suspended === true,
    credits: Number(r.credits) || 0,
    subCredits: Number(r.subCredits) || 0,
    createdAt: String(r.createdAt ?? ""),
  };
}

/**
 * Finds accounts by email, BQ user id or uid. Exact matches are tried first
 * (cheap, indexed); a bounded scan then supports partial name/email search.
 */
export async function findUsers(query: string, limit = 20): Promise<AdminUserSummary[]> {
  const term = query.trim();
  if (!term) return [];
  const found = new Map<string, AdminUserSummary>();

  const byId = await adminGetDoc(`users/${term}`).catch(() => null);
  if (byId) found.set(term, mapUserSummary(byId, term));

  for (const field of ["email", "userId"] as const) {
    const value = field === "email" ? term.toLowerCase() : term.toUpperCase();
    try {
      const rows = await adminQuery({
        from: [{ collectionId: "users" }],
        where: {
          fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } },
        },
        limit: 5,
      });
      for (const row of rows) {
        const summary = mapUserSummary(row);
        if (summary.uid) found.set(summary.uid, summary);
      }
    } catch {
      /* field may not be indexed on legacy documents */
    }
  }

  if (found.size < limit) {
    const lower = term.toLowerCase();
    try {
      const rows = await adminQuery({ from: [{ collectionId: "users" }], limit: 400 });
      for (const row of rows) {
        const summary = mapUserSummary(row);
        const haystack =
          `${summary.email} ${summary.fullName} ${summary.userId} ${summary.uid}`.toLowerCase();
        if (summary.uid && haystack.includes(lower)) found.set(summary.uid, summary);
        if (found.size >= limit) break;
      }
    } catch (error) {
      console.error("findUsers scan failed", error);
    }
  }

  return [...found.values()].slice(0, limit);
}

/** Marks an original entry as reversed. Never changes its amount. */
export async function markTransactionReversed(
  id: string,
  reversalId: string,
  adminUid: string,
): Promise<void> {
  await adminSetDoc(`creditTransactions/${id}`, {
    reversed: true,
    reversedBy: reversalId,
    reversedAt: new Date().toISOString(),
    reversedByAdmin: adminUid,
  });
}

/** Spend credits: subscription bucket first (it expires), then permanent. */
export async function spendCredits(input: {
  uid: string;
  feature: string;
  credits: number;
  note?: string;
  reason?: string;
  type?: Extract<LedgerType, "spend" | "usage">;
  metadata?: Record<string, unknown>;
  requestId?: string;
}): Promise<CreditBalance> {
  const cost = Math.max(0, roundCredits(input.credits));
  let profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile) throw new Error("Account not found.");
  if (profile.suspended === true) throw new Error("Your account is suspended.");
  let balance = readBalance(profile);
  if (cost === 0) return balance;

  if (isAdminProfile(profile)) {
    const testMode = await getAdminTestMode();
    await writeLedger({
      uid: input.uid, type: input.type ?? "spend", feature: input.feature,
      credits: 0, balanceAfter: balance.total,
      note: input.note ? `${input.note} (admin${testMode.enabled ? " test mode" : ""}, not charged)` : `admin${testMode.enabled ? " test mode" : ""}, not charged`,
      reason: input.reason ?? "Administrator bypass — feature testing",
    });
    await recordProviderCost({ uid: input.uid, feature: input.feature, creditsWaived: cost, testMode: testMode.enabled, note: input.note });
    const { logAudit } = await import("@/lib/audit.server");
    await logAudit({
      actorUid: input.uid, actorEmail: typeof profile.email === "string" ? profile.email : null,
      action: "credits.admin_bypass", target: input.feature, amount: cost,
      metadata: { note: input.note, testMode: testMode.enabled },
    });
    return balance;
  }

  // Initialise the same date-scoped daily and one-time trial buckets used by
  // the native Worker before checking or deducting the shared account balance.
  await ensureSharedAllowances(input.uid);
  profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile) throw new Error("Account not found.");
  balance = readBalance(profile);
  // Regular fixed-price charges use paid buckets. The explicitly eligible daily free actions
  // (one upload or one image/file generation) deduct their one credit through spendDailyFreeCredit.
  const paidSpendable = balance.permanent + balance.subscription;
  if (paidSpendable < cost) {
    throw new Error(`Not enough purchased credits. This operation costs ${cost} credits and you have ${paidSpendable} paid credits. Buy credits to continue.`);
  }

  const after = await adminUpdateAtomic(`users/${input.uid}`, (current) => {
    if (!current) throw new Error("Account not found.");
    if (current.suspended === true) throw new Error("Your account is suspended.");
    const liveBalance = readBalance(current);
    const paidLiveSpendable = liveBalance.permanent + liveBalance.subscription;
    if (paidLiveSpendable < cost) throw new Error(`Not enough paid credits. Daily free credits can only be used for BQ-7-Star chat. This costs ${cost} credits and you have ${paidLiveSpendable} paid credits. Visit the Credit Store to top up.`);
    const fromDaily = 0;
    const afterDaily = cost;
    const fromTrial = Math.min(liveBalance.trial, afterDaily);
    const afterTrial = afterDaily - fromTrial;
    const fromSub = Math.min(liveBalance.subscription, afterTrial);
    const fromPerm = afterTrial - fromSub;
    const next: CreditBalance = {
      ...liveBalance,
      daily: liveBalance.daily - fromDaily,
      trial: liveBalance.trial - fromTrial,
      subscription: liveBalance.subscription - fromSub,
      permanent: liveBalance.permanent - fromPerm,
      total: liveBalance.total - cost,
    };
    return {
      patch: {
        credits: next.permanent,
        subCredits: next.subscription,
        trialCredits: next.trial,
        dailyFreeCredits: next.daily,
        dailyFreeCreditsDate: liveBalance.dailyDate,
        dailyFreeCreditsTimeZone: liveBalance.dailyFreeCreditsTimeZone,
        dailyFreeCreditsRenewalTime: liveBalance.dailyFreeCreditsRenewalTime,
        updatedAt: new Date().toISOString(),
      },
      result: next,
    };
  });

  await writeLedger({
    uid: input.uid, type: input.type ?? "spend", feature: input.feature,
    credits: -cost, balanceAfter: after.total, note: input.note,
    reason: input.reason, requestId: input.requestId,
    metadata: JSON.stringify({
      ...(input.metadata ?? {}),
      buckets: { daily: balance.daily > 0, trial: balance.trial > 0 },
      sharedBalance: true,
    }).slice(0, 2000),
  });
  void import("@/lib/alerts.server").then((m) => m.checkLowCredits(input.uid, after.total)).catch(() => undefined);
  return after;
}

/**
 * Spend exactly one shared daily free credit on one eligible operation.
 * The daily credit is a real account-balance deduction, not just a usage counter.
 */
export async function spendDailyFreeCredit(input: { uid: string; feature: string; note?: string }): Promise<CreditBalance> {
  await ensureSharedAllowances(input.uid);
  const profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile) throw new Error("Account not found.");
  if (isAdminProfile(profile)) return readBalance(profile);
  const after = await adminUpdateAtomic(`users/${input.uid}`, current => {
    if (!current) throw new Error("Account not found.");
    if (current.suspended === true) throw new Error("Your account is suspended.");
    const everPaid = current.hasEverPurchasedCredits === true || current.hasEverSubscribed === true ||
      (String(current.subscriptionPlan || "free").toLowerCase() !== "free" && String(current.subscriptionPlan || "").length > 0);
    if (everPaid) throw new Error("You need purchased credits to use this feature. Visit the Credit Store to top up.");
    const live = readBalance(current);
    if (live.daily < 1) throw new Error("You’ve used your free credit for today. Your free credit refreshes tomorrow. Buy credits to continue.");
    const next: CreditBalance = { ...live, daily: roundCredits(live.daily - 1), total: roundCredits(live.total - 1) };
    return { patch: { dailyFreeCredits: next.daily, dailyFreeCreditsDate: live.dailyDate, updatedAt: new Date().toISOString() }, result: next };
  });
  await writeLedger({
    uid: input.uid, type: "usage", feature: input.feature, credits: -1,
    balanceAfter: after.total, note: input.note ?? "Daily free credit used",
    metadata: JSON.stringify({ bucket: "dailyFreeCredits", dailyDate: after.dailyDate }).slice(0, 1000),
  });
  return after;
}

/** Restore the shared daily free credit when a generation fails before delivery. */
export async function refundDailyFreeCredit(input: { uid: string; feature: string; note?: string }): Promise<void> {
  await ensureSharedAllowances(input.uid);
  const profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile || isAdminProfile(profile)) return;
  const config = await adminGetDoc("adminAdvancedOptions/daily_free_credits_config");
  const freeCreditEnabled = config == null || config.enabled === true;
  const configuredDailyCredits = Number(config?.credits ?? 1);
  if (!freeCreditEnabled || !Number.isFinite(configuredDailyCredits) || configuredDailyCredits < 1) return;
  const restored = await adminUpdateAtomic(`users/${input.uid}`, current => {
    if (!current) return { patch: {}, result: false };
    const everPaid = current.hasEverPurchasedCredits === true || current.hasEverSubscribed === true ||
      (String(current.subscriptionPlan || "free").toLowerCase() !== "free" && String(current.subscriptionPlan || "").length > 0);
    if (everPaid || String(current.dailyFreeCreditsDate || "") !== String(profile.dailyFreeCreditsDate || "")) {
      return { patch: {}, result: false };
    }
    const live = readBalance(current);
    if (live.daily >= 1) return { patch: {}, result: false };
    return { patch: { dailyFreeCredits: 1, dailyFreeCreditsDate: live.dailyDate, updatedAt: new Date().toISOString() }, result: true };
  });
  if (restored) {
    const balance = await getBalance(input.uid);
    await writeLedger({
      uid: input.uid, type: "refund", feature: input.feature, credits: 1,
      balanceAfter: balance.total, note: input.note ?? "Daily free credit returned after failed generation",
      metadata: JSON.stringify({ bucket: "dailyFreeCredits", dailyDate: balance.dailyDate }).slice(0, 1000),
    });
  }
}

/** Add permanent (never-expiring) credits. */
export async function grantCredits(input: {
  uid: string;
  credits: number;
  feature: string;
  type?: LedgerType;
  amount?: number;
  currency?: string;
  reference?: string;
  note?: string;
  reason?: string;
  adminUid?: string;
  adminEmail?: string;
  relatedTransactionId?: string;
  /** Pre-chosen ledger id so the caller can reference the new entry. */
  ledgerId?: string;
}): Promise<CreditBalance> {
  const amount = Math.max(0, roundCredits(input.credits));
  const profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile) throw new Error("Account not found.");
  const balance = readBalance(profile);
  const permanent = balance.permanent + amount;
  await adminSetDoc(`users/${input.uid}`, { credits: permanent, ...(input.type === "purchase" ? { hasEverPurchasedCredits: true, dailyFreeCredits: 0 } : {}), updatedAt: new Date() });
  const after = { ...balance, permanent, total: permanent + balance.subscription + balance.trial + balance.daily };
  await writeLedger({
    uid: input.uid,
    type: input.type ?? "grant",
    feature: input.feature,
    credits: amount,
    balanceAfter: after.total,
    amount: input.amount,
    currency: input.currency,
    reference: input.reference,
    note: input.note,
    reason: input.reason,
    adminUid: input.adminUid,
    adminEmail: input.adminEmail,
    relatedTransactionId: input.relatedTransactionId,
    ledgerId: input.ledgerId,
  });
  const { logAudit } = await import("@/lib/audit.server");
  await logAudit({
    actorUid: input.adminUid ?? input.uid,
    actorEmail: input.adminEmail ?? (typeof profile.email === "string" ? profile.email : null),
    action: `credits.${input.type ?? "grant"}`,
    target: `users/${input.uid}`,
    amount,
    metadata: {
      feature: input.feature,
      reference: input.reference,
      note: input.note,
      reason: input.reason,
      relatedTransactionId: input.relatedTransactionId,
    },
  });
  return after;
}

/**
 * Refunds credits for a job that failed after it was charged.
 * Safe to call more than once only with a distinct `reference`; callers pass the
 * job id so the ledger keeps a clear audit trail.
 */
export async function refundCredits(input: {
  uid: string;
  credits: number;
  feature: string;
  reference?: string;
  note?: string;
}): Promise<CreditBalance | null> {
  const amount = Math.max(0, roundCredits(input.credits));
  if (amount === 0) return null;
  return grantCredits({
    uid: input.uid,
    credits: amount,
    feature: input.feature,
    type: "refund",
    reference: input.reference,
    note: input.note ?? "Automatic refund — job did not complete.",
  });
}

/** Remove credits (admin correction). Never goes below zero. */
export async function removeCredits(input: {
  uid: string;
  credits: number;
  note?: string;
  reason?: string;
  type?: Extract<LedgerType, "remove" | "admin_adjustment" | "admin_reversal">;
  feature?: string;
  adminUid?: string;
  adminEmail?: string;
  relatedTransactionId?: string;
  ledgerId?: string;
}): Promise<CreditBalance> {
  const amount = Math.max(0, roundCredits(input.credits));
  const profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile) throw new Error("Account not found.");
  const balance = readBalance(profile);
  const fromPerm = Math.min(balance.permanent, amount);
  const fromSub = Math.min(balance.subscription, amount - fromPerm);
  await adminSetDoc(`users/${input.uid}`, {
    credits: balance.permanent - fromPerm,
    subCredits: balance.subscription - fromSub,
    updatedAt: new Date(),
  });
  const after: CreditBalance = {
    ...balance,
    permanent: balance.permanent - fromPerm,
    subscription: balance.subscription - fromSub,
    total: balance.total - fromPerm - fromSub,
  };
  await writeLedger({
    uid: input.uid,
    type: input.type ?? "remove",
    feature: input.feature ?? "admin-adjustment",
    credits: -(fromPerm + fromSub),
    balanceAfter: after.total,
    note: input.note,
    reason: input.reason,
    adminUid: input.adminUid,
    adminEmail: input.adminEmail,
    relatedTransactionId: input.relatedTransactionId,
    ledgerId: input.ledgerId,
  });
  const { logAudit } = await import("@/lib/audit.server");
  await logAudit({
    actorUid: input.adminUid ?? input.uid,
    actorEmail: input.adminEmail ?? (typeof profile.email === "string" ? profile.email : null),
    action: `credits.${input.type ?? "remove"}`,
    target: `users/${input.uid}`,
    amount: fromPerm + fromSub,
    metadata: { note: input.note, reason: input.reason },
  });
  return after;
}

/** Add expiring subscription credits and set/extend the expiry window. */
export async function grantSubscriptionCredits(input: {
  uid: string;
  credits: number;
  period: SubscriptionPeriod;
  planId: string;
  amount: number;
  currency: string;
  reference: string;
  /** Overrides the period window (used for time-limited credit packs). */
  days?: number;
}): Promise<CreditBalance> {
  const profile = await adminGetDoc(`users/${input.uid}`);
  if (!profile) throw new Error("Account not found.");
  const balance = readBalance(profile);
  const days = input.days && input.days > 0 ? input.days : PERIOD_DAYS[input.period];
  const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
  const subCredits = balance.subscription + Math.max(0, Math.round(input.credits));

  await adminSetDoc(`users/${input.uid}`, {
    subCredits,
    subExpiresAt: expiresAt,
    subscriptionPlan: input.planId,
    hasEverPurchasedCredits: true,
    dailyFreeCredits: 0,
    subscriptionPeriod: input.period,
    updatedAt: new Date(),
  });

  const after: CreditBalance = {
    ...balance,
    permanent: balance.permanent,
    subscription: subCredits,
    total: balance.permanent + subCredits + balance.trial + balance.daily,
    subscriptionExpiresAt: expiresAt,
    plan: input.planId,
  };
  await writeLedger({
    uid: input.uid,
    type: "purchase",
    feature: `subscription:${input.planId}`,
    credits: input.credits,
    balanceAfter: after.total,
    amount: input.amount,
    currency: input.currency,
    reference: input.reference,
    note: `Subscription credits expire ${expiresAt.slice(0, 10)}`,
  });
  return after;
}

export async function listUserTransactions(uid: string, limit = 100): Promise<LedgerEntry[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "creditTransactions" }],
    where: {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
    },
    limit,
  });
  return rows.map(mapLedger).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listAllTransactions(limit = 500): Promise<LedgerEntry[]> {
  const rows = await adminQuery({ from: [{ collectionId: "creditTransactions" }], limit });
  return rows.map(mapLedger).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function mapLedger(r: Record<string, unknown>): LedgerEntry {
  return {
    id: String(r.id ?? ""),
    uid: String(r.uid ?? ""),
    type: (LEDGER_TYPES as readonly string[]).includes(String(r.type))
      ? (String(r.type) as LedgerType)
      : "spend",
    feature: String(r.feature ?? ""),
    credits: Number(r.credits) || 0,
    balanceAfter: Number(r.balanceAfter) || 0,
    amount: r.amount === undefined || r.amount === null ? undefined : Number(r.amount),
    currency: r.currency ? String(r.currency) : undefined,
    reference: r.reference ? String(r.reference) : undefined,
    note: r.note ? String(r.note) : undefined,
    reason: r.reason ? String(r.reason) : undefined,
    adminUid: r.adminUid ? String(r.adminUid) : undefined,
    adminEmail: r.adminEmail ? String(r.adminEmail) : undefined,
    relatedTransactionId: r.relatedTransactionId ? String(r.relatedTransactionId) : undefined,
    reversed: r.reversed === true,
    reversedBy: r.reversedBy ? String(r.reversedBy) : undefined,
    reversedAt: r.reversedAt ? String(r.reversedAt) : undefined,
    metadata: r.metadata ? String(r.metadata) : undefined,
    createdAt: String(r.createdAt ?? ""),
  };
}

/* -------------------------------------------------------------------------- */
/* Purchases                                                                   */
/* -------------------------------------------------------------------------- */

export type PurchaseRecord = {
  id: string;
  uid: string;
  email: string;
  kind: "package" | "subscription" | "business" | "business_addon" | "product";
  planId: string;
  planName: string;
  credits: number;
  amount: number;
  currency: string;
  status: "pending" | "completed" | "refunded" | "failed";
  provider: string;
  promoCode?: string;
  receiptNo: string;
  createdAt: string;
  /** Provider transaction reference (Paystack reference). */
  reference?: string;
  /** Set once credits have actually been delivered — makes fulfilment idempotent. */
  fulfilledAt?: string;
  period?: SubscriptionPeriod;
  autoRenew?: boolean;
  /** Business Plan orders only. */
  businessCycle?: "monthly" | "yearly";
  companyName?: string;
  /** Business add-on orders only: how many units were bought. */
  addonQuantity?: number;
  /** Specialist product orders only (TruthGuard AI and friends). */
  productId?: string;
  productPeriod?: "monthly" | "yearly";
};

export async function recordPurchase(
  record: Omit<PurchaseRecord, "id" | "createdAt">,
  id: string = newId(),
): Promise<string> {
  await adminSetDoc(`purchases/${id}`, { ...record, createdAt: new Date().toISOString() });
  // Revenue analytics feed.
  if (record.status === "completed") {
    await adminSetDoc(`payments/${id}`, {
      uid: record.uid,
      email: record.email,
      amount: record.amount,
      currency: record.currency,
      kind: record.kind,
      createdAt: new Date().toISOString(),
    });
  }
  return id;
}

/**
 * Deliver the credits for a purchase exactly once.
 *
 * Both the Paystack verification path and the admin "approve order" action go
 * through this function so the ledger, the user balance and the revenue
 * dashboard can never disagree about how many credits were sold.
 */
export async function fulfilPurchase(
  id: string,
  opts: { note?: string } = {},
): Promise<{ ok: boolean; alreadyFulfilled: boolean; purchase: PurchaseRecord }> {
  const purchase = await getPurchase(id);
  if (!purchase) throw new Error("Order not found.");
  if (purchase.fulfilledAt) return { ok: true, alreadyFulfilled: true, purchase };

  // Claim the order first so a duplicate webhook cannot double-credit.
  await adminSetDoc(`purchases/${id}`, {
    fulfilledAt: new Date().toISOString(),
    status: "completed",
  });

  try {
    if (purchase.kind === "product") {
      const solutions = await import("@/lib/solutions.server");
      const productId = purchase.productId ?? "truthguard";
      const subscription = await solutions.activatePlan({
        uid: purchase.uid,
        email: purchase.email,
        productId,
        planId: purchase.planId as "plus" | "pro" | "team",
        period: purchase.productPeriod ?? "monthly",
        reference: purchase.reference ?? purchase.receiptNo,
      });
      const nativePlanIds: Record<string, Record<string, string>> = {
        truthguard: { plus: "tgplus", pro: "tgpro", team: "tgteam" },
        lifematters: { plus: "lmstandard", pro: "lmultimate" },
      };
      const modules: Record<string, string> = {
        truthguard: "truthguard",
        lifematters: "life-mathis",
      };
      const canonicalPlanId = nativePlanIds[productId]?.[purchase.planId] ?? purchase.planId;
      const canonicalModule = modules[productId];
      if (canonicalModule) {
        const { grantEntitlement } = await import("@/lib/entitlements.server");
        await grantEntitlement(purchase.uid, {
          planId: canonicalPlanId,
          module: canonicalModule,
          state: "active",
          source: "paystack",
          startsAt: subscription.startedAt,
          expiresAt: subscription.expiresAt,
          includedFeatures: [],
        });
      }
    } else if (purchase.kind === "business_addon") {
      const business = await import("@/lib/business.server");
      await business.activateAddon({
        uid: purchase.uid,
        email: purchase.email,
        addonId: purchase.planId,
        quantity: purchase.addonQuantity ?? 1,
        cycle: purchase.businessCycle ?? "monthly",
        reference: purchase.reference ?? purchase.receiptNo,
      });
    } else if (purchase.kind === "business") {
      const business = await import("@/lib/business.server");
      const pricing = await business.getBusinessPricing();
      const tier = pricing.tiers.find((t) => t.id === purchase.planId);
      if (!tier) throw new Error("Business plan not found for this order.");
      const cycle = purchase.businessCycle ?? "monthly";
      await business.activateSubscription({
        uid: purchase.uid,
        email: purchase.email,
        tierId: tier.id,
        tierName: tier.name,
        cycle,
        amount: purchase.amount,
        currency: purchase.currency,
        reference: purchase.reference ?? purchase.receiptNo,
        autoRenew: purchase.autoRenew !== false,
        ...(purchase.companyName ? { companyName: purchase.companyName } : {}),
      });
      const { mirrorBusinessEntitlement } = await import("./business-ai.server");
      await mirrorBusinessEntitlement(
        purchase.uid,
        tier.id,
        cycle === "yearly" ? 365 : 30,
        "paystack",
      );
    } else if (purchase.kind === "subscription") {
      const pricing = await getPricing();
      const plan = pricing.subscriptions.find((p) => p.id === purchase.planId);
      await grantSubscriptionCredits({
        uid: purchase.uid,
        credits: purchase.credits,
        period: purchase.period ?? plan?.period ?? "monthly",
        planId: purchase.planId,
        amount: purchase.amount,
        currency: purchase.currency,
        reference: purchase.reference ?? purchase.receiptNo,
      });
    } else {
      const pricing = await getPricing();
      const pack = pricing.packages.find((p) => p.id === purchase.planId);
      const validityDays = pack?.validityDays ?? 0;
      if (validityDays > 0) {
        // Time-limited pack: credits live in the expiring bucket.
        await grantSubscriptionCredits({
          uid: purchase.uid,
          credits: purchase.credits,
          period: "monthly",
          days: validityDays,
          planId: purchase.planId,
          amount: purchase.amount,
          currency: purchase.currency,
          reference: purchase.reference ?? purchase.receiptNo,
        });
      } else {
        await grantCredits({
          uid: purchase.uid,
          credits: purchase.credits,
          feature: `package:${purchase.planId}`,
          type: "purchase",
          amount: purchase.amount,
          currency: purchase.currency,
          reference: purchase.reference ?? purchase.receiptNo,
          note: opts.note ?? `Paid order ${purchase.receiptNo}`,
        });
      }
    }
  } catch (error) {
    // Release the claim so the order can be retried.
    await adminSetDoc(`purchases/${id}`, { fulfilledAt: "", status: "pending" });
    throw error;
  }

  await adminSetDoc(`payments/${id}`, {
    uid: purchase.uid,
    email: purchase.email,
    amount: purchase.amount,
    currency: purchase.currency,
    kind: purchase.kind,
    credits: purchase.credits,
    planId: purchase.planId,
    provider: purchase.provider,
    reference: purchase.reference ?? purchase.receiptNo,
    createdAt: new Date().toISOString(),
  });

  return { ok: true, alreadyFulfilled: false, purchase: { ...purchase, status: "completed" } };
}

export async function setPurchaseStatus(
  id: string,
  status: PurchaseRecord["status"],
): Promise<void> {
  await adminSetDoc(`purchases/${id}`, { status, updatedAt: new Date().toISOString() });
  if (status === "completed") {
    const purchase = await getPurchase(id);
    if (purchase) {
      await adminSetDoc(`payments/${id}`, {
        uid: purchase.uid,
        email: purchase.email,
        amount: purchase.amount,
        currency: purchase.currency,
        kind: purchase.kind,
        createdAt: new Date().toISOString(),
      });
    }
  }
  if (status === "refunded") await adminDeleteDoc(`payments/${id}`).catch(() => undefined);
}

export async function getPurchase(id: string): Promise<PurchaseRecord | null> {
  const doc = await adminGetDoc(`purchases/${id}`);
  if (!doc) return null;
  return { id, ...(doc as unknown as Omit<PurchaseRecord, "id">) };
}

export async function listPurchases(uid?: string, limit = 300): Promise<PurchaseRecord[]> {
  const query: Record<string, unknown> = { from: [{ collectionId: "purchases" }], limit };
  if (uid) {
    query.where = {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
    };
  }
  const rows = await adminQuery(query);
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      email: String(r.email ?? ""),
      kind: (String(r.kind ?? "package") as PurchaseRecord["kind"]) ?? "package",
      planId: String(r.planId ?? ""),
      planName: String(r.planName ?? ""),
      credits: Number(r.credits) || 0,
      amount: Number(r.amount) || 0,
      currency: String(r.currency ?? "USD"),
      status: (String(r.status ?? "completed") as PurchaseRecord["status"]) ?? "completed",
      provider: String(r.provider ?? "manual"),
      promoCode: r.promoCode ? String(r.promoCode) : undefined,
      receiptNo: String(r.receiptNo ?? ""),
      createdAt: String(r.createdAt ?? ""),
      reference: r.reference ? String(r.reference) : undefined,
      fulfilledAt: r.fulfilledAt ? String(r.fulfilledAt) : undefined,
      period: r.period ? (String(r.period) as SubscriptionPeriod) : undefined,
      autoRenew: r.autoRenew === true,
      addonQuantity: r.addonQuantity ? Number(r.addonQuantity) : undefined,
      businessCycle: r.businessCycle
        ? (String(r.businessCycle) as "monthly" | "yearly")
        : undefined,
      companyName: r.companyName ? String(r.companyName) : undefined,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* -------------------------------------------------------------------------- */
/* Free daily allowances                                                       */
/* -------------------------------------------------------------------------- */

export type DailyKind = keyof DailyLimits;

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export type DailyChatUsage = {
  date: string;
  used: number;
  limit: number;
};

export async function getDailyChatUsage(uid: string): Promise<DailyChatUsage> {
  const balance = await getBalance(uid);
  // Compatibility DTO only: no second free-message pool beside the daily credit.
  return { date: balance.dailyDate, used: 0, limit: 0 };
}

export type DailyUsage = Record<DailyKind, number> & { date: string };

export async function getDailyUsage(uid: string): Promise<DailyUsage> {
  const date = todayKey();
  const doc = await adminGetDoc(`dailyUsage/${uid}_${date}`);
  return {
    date,
    fileUploads: Number(doc?.fileUploads) || 0,
    imageGenerations: Number(doc?.imageGenerations) || 0,
    fileGenerations: Number(doc?.fileGenerations) || 0,
    imageAnalysis: Number(doc?.imageAnalysis) || 0,
    homeworkHelp: Number(doc?.homeworkHelp) || 0,
    dailyFreeChatRequests: Number(doc?.dailyFreeChatRequests) || 0,
  };
}

/**
 * Consume one unit of a free daily allowance.
 * Returns `{ allowed, used, limit }`. Limits reset automatically every 24h
 * because the counter document is keyed by date.
 */
export async function consumeDaily(
  uid: string,
  kind: DailyKind,
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const pricing = await getPricing();
  const configuredLimit = Math.max(0, Number(pricing.dailyLimits[kind]) || 0);
  const limit = ["fileUploads", "imageGenerations", "fileGenerations"].includes(kind)
    ? Math.min(1, configuredLimit)
    : configuredLimit;
  const profile = await adminGetDoc(`users/${uid}`);
  if (isAdminProfile(profile)) return { allowed: true, used: 0, limit: ADMIN_CREDITS };
  const usage = await getDailyUsage(uid);
  const used = usage[kind];
  if (used >= limit) return { allowed: false, used, limit };
  const path = `dailyUsage/${uid}_${usage.date}`;
  return adminUpdateAtomic(path, (current): { patch: Record<string, string | number>; result: { allowed: boolean; used: number; limit: number } } => {
    const currentUsed = Math.max(0, Number(current?.[kind]) || 0);
    if (currentUsed >= limit) return { patch: {}, result: { allowed: false, used: currentUsed, limit } };
    const nextUsed = currentUsed + 1;
    return { patch: { uid, date: usage.date, [kind]: nextUsed, updatedAt: new Date().toISOString() }, result: { allowed: true, used: nextUsed, limit } };
  });
}

/* -------------------------------------------------------------------------- */
/* Live camera sessions                                                        */
/* -------------------------------------------------------------------------- */

export type CameraSession = {
  id: string;
  uid: string;
  quality: string;
  seconds: number;
  creditsSpent: number;
  startedAt: string;
  endedAt?: string;
  /** Server clock of the last billed tick — bounds how much can be charged. */
  lastTickAt?: string;
};

export async function startCameraSession(uid: string, quality: string): Promise<string> {
  const id = newId();
  const now = new Date().toISOString();
  await adminSetDoc(`cameraSessions/${id}`, {
    uid,
    quality,
    seconds: 0,
    creditsSpent: 0,
    startedAt: now,
    lastTickAt: now,
  });
  return id;
}

export async function getCameraSession(id: string): Promise<CameraSession | null> {
  const doc = await adminGetDoc(`cameraSessions/${id}`);
  if (!doc) return null;
  return {
    id,
    uid: String(doc.uid ?? ""),
    quality: String(doc.quality ?? "standard"),
    seconds: Number(doc.seconds) || 0,
    creditsSpent: Number(doc.creditsSpent) || 0,
    startedAt: String(doc.startedAt ?? ""),
    endedAt: doc.endedAt ? String(doc.endedAt) : undefined,
    lastTickAt: doc.lastTickAt ? String(doc.lastTickAt) : undefined,
  };
}

/** Accumulates billed seconds/credits — totals are never overwritten. */
export async function addCameraSessionUsage(
  id: string,
  patch: { seconds: number; creditsSpent: number; ended?: boolean },
): Promise<void> {
  const session = await getCameraSession(id);
  await adminSetDoc(`cameraSessions/${id}`, {
    seconds: (session?.seconds ?? 0) + Math.max(0, patch.seconds),
    creditsSpent: (session?.creditsSpent ?? 0) + Math.max(0, patch.creditsSpent),
    lastTickAt: new Date().toISOString(),
    ...(patch.ended ? { endedAt: new Date().toISOString() } : {}),
  });
}

/** Records an authorised quality change on a live session. */
export async function setCameraSessionQuality(id: string, quality: string): Promise<void> {
  await adminSetDoc(`cameraSessions/${id}`, {
    quality,
    qualityChangedAt: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* AI Chat credit accounting                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Pre-flight usage estimate for one AI request. Credits are never a flat fee
 * per message: this converts the estimated token footprint (and the model that
 * will serve it) into credits using the admin-configured metering rates.
 */
export async function estimateChatCost(input: {
  uid: string;
  inputTokens: number;
  modelId?: string;
  expectedOutputTokens?: number;
}): Promise<{ credits: number; maxRequestTokens: number }> {
  const { getAiModelConfig } = await import("@/lib/ai-models.server");
  const { priceProviderTokens, planIncludesUsage } = await import("@/lib/usage-billing.server");
  const [config, balance, planIncluded] = await Promise.all([
    getAiModelConfig(),
    getBalance(input.uid),
    planIncludesUsage(input.uid, "chat"),
  ]);
  // A plan with active included chat access is a paid customer even if its
  // current subscription-credit bucket happens to be empty.
  const customerClass =
    balance.permanent > 0 || balance.subscription > 0 || Boolean(balance.subscriptionExpiresAt) || planIncluded
      ? "paid"
      : "free";
  const quote = await priceProviderTokens({
    model: input.modelId ?? config.openaiDefaultModel,
    customerClass,
    feature: "chat",
    inputTokens: Math.ceil(input.inputTokens),
    outputTokens: input.expectedOutputTokens ?? 2000,
  });
  return {
    // Reserve the full configured output budget plus a 25% safety margin
    // before streaming. This prevents a response from consuming credits
    // beyond the amount that was secured before the provider was called.
    credits: quote.credits * 1.25,
    maxRequestTokens: config.metering.maxRequestTokens,
  };
}
export const INSUFFICIENT_CREDITS_MESSAGE =
  "This request is larger than your available credit balance. Please purchase more credits to continue.";

export type ChatReservation = {
  id: string;
  uid: string;
  createdAt: string;
  estimatedCost: number;
  finalCost: number | null;
  settledAt: string | null;
  status: "reserved" | "settled" | "released";
  requestId: string;
  /** Whether this reservation was eligible to use the daily free allowance. */
  freeEligible: boolean;
  /** How many free requests were consumed (0 if paid). */
  freeConsumed: number;
  /** Whether purchased credits or an active paid subscription existed at reservation time. */
  paidEligible: boolean;
  /** Administrator requests are never charged. */
  admin: boolean;
  /** Balance before the reservation was taken (for the usage dashboard). */
  balanceBefore: number;
  modelId: string;
  planIncluded: boolean;
};

export async function getChatReservation(id: string): Promise<ChatReservation | null> {
  const doc = await adminGetDoc(`chatReservations/${id}`);
  if (!doc) return null;
  return {
    id,
    uid: String(doc.uid ?? ""),
    createdAt: String(doc.createdAt ?? ""),
    estimatedCost: Number(doc.estimatedCost) || 0,
    finalCost: doc.finalCost === null || doc.finalCost === undefined ? null : Number(doc.finalCost),
    settledAt: doc.settledAt ? String(doc.settledAt) : null,
    status: (String(doc.status ?? "reserved") as ChatReservation["status"]) ?? "reserved",
    requestId: String(doc.requestId ?? ""),
    freeEligible: doc.freeEligible === true,
    freeConsumed: Number(doc.freeConsumed) || 0,
    paidEligible: doc.paidEligible === true,
    admin: doc.admin === true,
    balanceBefore: Number(doc.balanceBefore) || 0,
    modelId: String(doc.modelId ?? ""),
    planIncluded: doc.planIncluded === true,
  };
}

/**
 * Reserve credits for a chat request before streaming starts.
 * If the user still has free daily requests, the reservation is freeEligible
 * but the allowance counter is NOT consumed until settlement.
 * Returns { reservationId, freeEligible, cost, balance }.
 */
export async function reserveChatCredits(input: {
  uid: string; estimatedCost: number; requestId: string; modelId?: string; purchasedOnly?: boolean; platform?: string;
}): Promise<{ reservationId: string; freeEligible: boolean; cost: number; balance: CreditBalance; admin: boolean; freeRemaining: number }> {
  await ensureSharedAllowances(input.uid);
  const { adminBypass } = await import("@/lib/admin-plan-switch.server");
  const { planIncludesUsage } = await import("@/lib/usage-billing.server");
  const profile = await adminGetDoc(`users/${input.uid}`);
  const admin = await adminBypass({ uid: input.uid, isAdmin: isAdminProfile(profile) });
  const planIncluded = input.purchasedOnly ? false : await planIncludesUsage(input.uid, "chat");
  const modelId = String(input.modelId || "").trim().toLowerCase();
  const isFreeModel = modelId === "gpt-6-luna";
  const id = safeKeyPath(`${input.uid}:${input.requestId}`);
  const userPath = `users/${input.uid}`, path = `chatReservations/${id}`, ledger = `creditTransactions/${id}:reserve`;
  const cost = admin || planIncluded ? 0 : Math.max(0, roundCredits(input.estimatedCost));

  // Website-only daily IP claim. Android/Worker allowance logic is deliberately
  // untouched. No raw IP is persisted and no additional secret is required.
  let websiteIpClaimPath: string | null = null;
  const { callerIp } = await import("@/lib/guard.server");
  const ip = await callerIp();
  // Use the single website-wide allowance timezone, not a per-account
  // preference, so two accounts on the same network share the same daily key.
  const dailyConfig = await adminGetDoc("adminAdvancedOptions/daily_free_credits_config");
  const sharedZone = String(dailyConfig?.timeZone || DEFAULT_FREE_CREDIT_TIME_ZONE);
  const sharedRenewal = String(dailyConfig?.renewalTime || "00:00");
  const dateKey = dailyCreditDateKey(new Date(), sharedZone, sharedRenewal);
  if (ip && dateKey && isFreeModel && !input.purchasedOnly) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${dateKey}:${ip.trim()}`));
    const fingerprint = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    websiteIpClaimPath = `websiteDailyIpClaims/${dateKey}_${fingerprint}`;
  }

  await adminAtomicDocuments([userPath, path, ledger, ...(websiteIpClaimPath ? [websiteIpClaimPath] : [])], docs => {
    const current = docs[userPath];
    if (!current || current.suspended === true) throw new Error("Account unavailable.");
    if (docs[path]) throw Object.assign(new Error("This chat request was already received. Wait for it to finish; do not resend it."), { status: 409 });
    const balance = readBalance({ ...current, isAdmin: false, role: "user", email: "", uid: "" });
    const paidCredits = balance.subscription + balance.permanent;
    const paidEligible = paidCredits > 0 || Boolean(balance.subscriptionExpiresAt) || planIncluded;
    const existingIpClaim = websiteIpClaimPath ? docs[websiteIpClaimPath] : null;
    const ipAllowed = Boolean(websiteIpClaimPath) && (!existingIpClaim || String(existingIpClaim.uid || "") === input.uid);
    const dailyAllowed = isFreeModel && !input.purchasedOnly && !paidEligible && ipAllowed;
    const dailyAvailable = dailyAllowed ? balance.daily : 0;
    const spendable = input.purchasedOnly ? paidCredits : paidCredits + dailyAvailable;
    if (!admin && spendable < cost) {
      const reason = !isFreeModel && !paidEligible ? "BQ-Codron requires purchased or active subscription credits. Daily free credits are available only for BQ-7-Star." :
        (!ipAllowed && !paidEligible ? "The daily website free credit for this network has already been claimed today." :
        (input.purchasedOnly ? "out_of_credits" : INSUFFICIENT_CREDITS_MESSAGE));
      throw Object.assign(new Error(reason), { status: 402, safeError: input.purchasedOnly ? "out_of_credits" : undefined });
    }
    const daily = Math.min(dailyAvailable, cost);
    const subscription = Math.min(balance.subscription, cost - daily);
    const permanent = roundCredits(cost - daily - subscription);
    const now = new Date().toISOString();
    const patches: Record<string, Record<string, unknown>> = {
      [userPath]: { dailyFreeCredits: roundCredits(balance.daily - daily), subCredits: roundCredits(balance.subscription - subscription), credits: roundCredits(balance.permanent - permanent) },
      [path]: { uid: input.uid, requestId: input.requestId, estimatedCost: cost, finalCost: null, status: "reserved", freeEligible: false, freeConsumed: 0, admin, planIncluded, modelId: input.modelId ?? "", balanceBefore: balance.total, createdAt: now,
        paidEligible, websiteIpClaimed: daily > 0, platform: input.platform === "android" ? "android" : "web", buckets: { daily, subscription, permanent }, dailyDate: balance.dailyDate, subExpiresAt: balance.subscriptionExpiresAt },
      [ledger]: { uid: input.uid, type: "usage", feature: "chat-reserve", credits: -cost, balanceAfter: roundCredits(balance.total - cost), requestId: input.requestId, source: "web", platform: "web", createdAt: now },
    };
    if (websiteIpClaimPath && daily > 0 && !existingIpClaim) {
      patches[websiteIpClaimPath] = { uid: input.uid, date: balance.dailyDate, claimedAt: now, source: "website_daily_free_credit" };
    }
    return { patches, result: true };
  });
  return { reservationId: id, freeEligible: false, cost, balance: await getBalance(input.uid), admin, freeRemaining: 0 };
}

/** Reservation, bucket adjustment, usage and ledger commit together or not at all. */
async function finishChatReservation(id: string, charge: number, status: "settled" | "released", usage: Record<string, unknown>) {
  const reservation = await getChatReservation(id);
  if (!reservation) throw new Error("Chat reservation not found.");
  const userPath = `users/${reservation.uid}`, path = `chatReservations/${id}`;
  const ledger = `creditTransactions/${id}:final`, usagePath = `providerUsage/${id}`;
  await adminAtomicDocuments([userPath, path, ledger, usagePath], docs => {
    const current = docs[userPath], row = docs[path];
    if (!current || !row) throw new Error("Account or reservation missing.");
    if (row.status !== "reserved") return { patches: {}, result: true };
    const balance = readBalance({ ...current, isAdmin: false, role: "user", email: "", uid: "" });
    const exempt = row.admin === true || row.planIncluded === true || row.freeEligible === true;
    let finalCost = status === "released" || exempt ? 0 : Math.max(0, roundCredits(charge));
    let delta = roundCredits(Number(row.estimatedCost || 0) - finalCost);
    let daily = balance.daily, subscription = balance.subscription, permanent = balance.permanent;
    if (delta >= 0) {
      // Restore the original bucket, not a new permanent credit grant.
      const buckets = row.buckets ?? { permanent: Number(row.estimatedCost || 0) };
      const restoredPermanent = Math.min(delta, Number(buckets.permanent) || 0); permanent += restoredPermanent; delta -= restoredPermanent;
      const restoredSub = Math.min(delta, Number(buckets.subscription) || 0); if (row.subExpiresAt === balance.subscriptionExpiresAt && balance.subscriptionExpiresAt) subscription += restoredSub; delta -= restoredSub;
      if (row.dailyDate === balance.dailyDate) daily = Math.min(1, daily + Math.min(delta, Number(buckets.daily) || 0));
    } else {
      const extra = Math.min(-delta, balance.total); finalCost = roundCredits(Number(row.estimatedCost || 0) + extra);
      const fromDaily = Math.min(daily, extra); daily -= fromDaily;
      const fromSub = Math.min(subscription, extra - fromDaily); subscription -= fromSub;
      permanent -= extra - fromDaily - fromSub;
    }
    const after = roundCredits(daily + subscription + permanent), now = new Date().toISOString();
    return { patches: {
      [userPath]: { credits: roundCredits(permanent), subCredits: roundCredits(subscription), dailyFreeCredits: roundCredits(daily) },
      // The reservation's own lifecycle status is authoritative: a failed
      // request's usage payload must not overwrite it with "failed".
      [path]: { ...usage, status, finalCost, settledAt: now },
      [ledger]: { uid: reservation.uid, type: finalCost < Number(row.estimatedCost || 0) ? "refund" : "usage", feature: "chat", credits: roundCredits(Number(row.estimatedCost || 0) - finalCost), balanceAfter: after, requestId: row.requestId, source: row.platform === "android" ? "android" : "web", platform: row.platform === "android" ? "android" : "web", createdAt: now },
      [usagePath]: { ...usage, uid: reservation.uid, reservationId: id, requestId: row.requestId, feature: "chat", creditsCharged: finalCost, creditsBefore: row.balanceBefore, creditsAfter: after, adminBypass: row.admin === true, freeRequest: row.freeEligible === true, status: status === "released" ? "failed" : "completed", source: row.platform === "android" ? "android" : "web", platform: row.platform === "android" ? "android" : "web", usageReported: (Number(usage.inputTokens) || 0) > 0 || (Number(usage.outputTokens) || 0) > 0, costReported: typeof usage.estimatedApiCostUsd === "number", creditSettlementReported: true, balanceReported: true, createdAt: now },
    }, result: true };
  });
  return getBalance(reservation.uid);
}

export async function releaseChatReservation(id: string): Promise<CreditBalance | null> {
  if (!await getChatReservation(id)) return null;
  return finishChatReservation(id, 0, "released", { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 });
}

export async function settleChatReservation(id: string, _actualCost: number, usage: {
  inputTokens?: number; outputTokens?: number; cachedInputTokens?: number; model?: string; provider?: string;
  estimatedApiCostUsd?: number; requestId?: string; status?: "completed" | "failed";
}): Promise<CreditBalance> {
  const reservation = await getChatReservation(id);
  if (!reservation) throw new Error("Chat reservation not found.");
  if (reservation.status !== "reserved") return getBalance(reservation.uid);
  if (usage.status === "failed") return finishChatReservation(id, 0, "released", usage);
  const hasUsage = (usage.inputTokens ?? 0) > 0 || (usage.outputTokens ?? 0) > 0;
  const { priceProviderTokens } = await import("@/lib/usage-billing.server");
  let measured: Awaited<ReturnType<typeof priceProviderTokens>> | null = null;
  if (hasUsage) {
    try {
      measured = await priceProviderTokens({
        model: usage.model ?? reservation.modelId,
        provider: usage.provider,
        feature: "chat",
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        cachedInputTokens: usage.cachedInputTokens ?? 0,
        customerClass: reservation.paidEligible ? "paid" : "free",
      });
    } catch (error) {
      // Admin-bypassed requests still need a usage record even if a price rule
      // is missing or the provider reports a model alias. Do not invent a charge;
      // retain the real token counts and flag the missing pricing for audit.
      if (!reservation.admin) throw error;
      return finishChatReservation(id, 0, "settled", {
        ...usage,
        estimatedApiCostUsd: 0,
        billingPolicyVersion: 0,
        providerRateVersion: "unreported",
        billingPricingError: error instanceof Error ? error.message.slice(0, 300) : "Pricing unavailable",
      });
    }
  }
  // No invented flat fee if provider usage is absent.
  return finishChatReservation(id, measured?.credits ?? 0, "settled", { ...usage,
    estimatedApiCostUsd: measured?.providerCostUsd ?? 0, billingPolicyVersion: 0,
    providerRateVersion: measured?.ruleVersion ?? "unreported" });
}

export type ProviderUsageRecord = {
  id: string;
  uid: string;
  reservationId?: string;
  requestId?: string;
  feature: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  cachedInputTokens: number;
  model: string;
  provider: string;
  estimatedApiCostUsd: number;
  creditsCharged: number;
  creditsBefore: number;
  creditsAfter: number;
  freeRequest: boolean;
  adminBypass: boolean;
  status: "completed" | "failed";
  platform?: string;
  source?: string;
  usageReported?: boolean;
  costReported?: boolean;
  creditSettlementReported?: boolean;
  balanceReported?: boolean;
  createdAt: string;
};

export async function recordProviderUsage(input: Omit<ProviderUsageRecord, "id" | "createdAt">): Promise<void> {
  const requestKey = String(input.requestId ?? "").trim();
  const id = requestKey
    ? "usage_" + safeKeyPath(`${input.uid}:${input.feature}:${requestKey}`)
    : newId();
  const path = `providerUsage/${id}`;
  const data = {
    uid: input.uid,
    reservationId: input.reservationId ?? "",
    requestId: requestKey,
    feature: input.feature,
    inputTokens: Math.max(0, Math.round(input.inputTokens)),
    outputTokens: Math.max(0, Math.round(input.outputTokens)),
    reasoningTokens: Math.max(0, Math.round(input.reasoningTokens || 0)),
    cachedInputTokens: Math.max(0, Math.round(input.cachedInputTokens)),
    totalTokens: Math.max(0, Math.round(input.inputTokens + input.outputTokens)),
    model: input.model,
    provider: input.provider,
    estimatedApiCostUsd: input.estimatedApiCostUsd,
    creditsCharged: Math.max(0, roundCredits(input.creditsCharged)),
    creditsBefore: roundCredits(input.creditsBefore),
    creditsAfter: roundCredits(input.creditsAfter),
    freeRequest: input.freeRequest === true,
    adminBypass: input.adminBypass === true,
    status: input.status,
    source: input.source ?? input.platform ?? "unknown",
    platform: input.platform ?? "unknown",
    usageReported: input.usageReported ?? (input.inputTokens > 0 || input.outputTokens > 0),
    costReported: input.costReported ?? (typeof input.estimatedApiCostUsd === "number" && input.estimatedApiCostUsd > 0),
    creditSettlementReported: input.creditSettlementReported ?? true,
    balanceReported: input.balanceReported ?? (input.creditsBefore !== 0 || input.creditsAfter !== 0),
    createdAt: new Date().toISOString(),
  };
  await adminAtomicDocuments([path], (docs) => {
    const existing = docs[path];
    if (existing) {
      const sameRequest =
        String(existing.uid ?? "") === input.uid &&
        String(existing.requestId ?? "") === requestKey &&
        String(existing.feature ?? "") === input.feature &&
        String(existing.model ?? "") === input.model &&
        String(existing.provider ?? "") === input.provider &&
        Number(existing.creditsCharged ?? 0) === Math.max(0, roundCredits(input.creditsCharged)) &&
        Number(existing.inputTokens ?? 0) === Math.max(0, Math.round(input.inputTokens)) &&
        Number(existing.outputTokens ?? 0) === Math.max(0, Math.round(input.outputTokens));
      if (sameRequest) return { patches: {}, result: undefined };
      throw new Error("provider_usage_id_conflict");
    }
    return { patches: { [path]: data as never }, result: undefined };
  });
}

function mapProviderUsage(r: Record<string, unknown>): ProviderUsageRecord {
  return {
    id: String(r.id ?? ""),
    uid: String(r.uid ?? ""),
    reservationId: r.reservationId ? String(r.reservationId) : undefined,
    requestId: r.requestId ? String(r.requestId) : undefined,
    feature: String(r.feature ?? ""),
    inputTokens: Number(r.inputTokens) || 0,
    outputTokens: Number(r.outputTokens) || 0,
    reasoningTokens: Number(r.reasoningTokens) || 0,
    cachedInputTokens: Number(r.cachedInputTokens) || 0,
    model: String(r.model ?? r.modelId ?? ""),
    provider: String(r.provider ?? r.providerId ?? ""),
    estimatedApiCostUsd: Number(r.estimatedApiCostUsd ?? r.providerCostUsd) || 0,
    creditsCharged: Number(r.creditsCharged ?? r.chargedCredits) || 0,
    creditsBefore: Number(r.creditsBefore) || 0,
    creditsAfter: Number(r.creditsAfter) || 0,
    freeRequest: r.freeRequest === true,
    adminBypass: r.adminBypass === true,
    status: r.status === "failed" ? "failed" : "completed",
    platform: String(r.platform ?? r.source ?? (r.migrationSource === "aiUsageLedger" ? "android" : "unknown")),
    source: String(r.source ?? (r.migrationSource === "aiUsageLedger" ? "android" : "unknown")),
    usageReported: r.usageReported === true || (r.usageReported === undefined && (Number(r.inputTokens) > 0 || Number(r.outputTokens) > 0)),
    costReported: r.costReported === true || (r.costReported === undefined && (Number(r.estimatedApiCostUsd ?? r.providerCostUsd) > 0 || Boolean(r.costStatus))),
    creditSettlementReported: r.creditSettlementReported === true || (r.creditSettlementReported === undefined && (Number(r.creditsCharged) > 0 || r.freeRequest === true || r.adminBypass === true)),
    balanceReported: r.balanceReported === true || (r.balanceReported === undefined && (Number(r.creditsBefore) !== 0 || Number(r.creditsAfter) !== 0)),
    createdAt: String(r.createdAt ?? ""),
  };
}

export async function listProviderUsage(uid: string, limit = 100): Promise<ProviderUsageRecord[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "providerUsage" }],
    where: {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
    },
    limit,
  });
  return rows.map(mapProviderUsage).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Every metered AI request, newest first — the admin usage dashboard feed. */
export async function listAllProviderUsage(limit = 200, since?: string): Promise<ProviderUsageRecord[]> {
  const collections = ["providerUsage", "aiUsageLedger"];
  const queries = collections.flatMap((collectionId) => {
    const base = { from: [{ collectionId }], limit };
    // Website writes ISO timestamp strings; Android Worker writes Firestore
    // timestamps. Legacy Worker rows may use either representation.
    return since
      ? [
          { ...base, where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: since } } } },
          { ...base, where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: since } } } },
        ]
      : [base];
  });
  const batches = await Promise.all(queries.map((query) => adminQuery(query)));
  const canonicalRows = batches.slice(0, queries.length / collections.length).flat();
  const legacyRows = batches.slice(queries.length / collections.length).flat();
  const byRequest = new Map<string, Record<string, unknown>>();
  // Canonical rows win when the same Android request also exists in the legacy ledger.
  for (const row of canonicalRows) {
    const key = String(row.uid ?? "") + ":" + String(row.requestId ?? row.id ?? "");
    byRequest.set(key, row);
  }
  for (const row of legacyRows) {
    const key = String(row.uid ?? "") + ":" + String(row.requestId ?? row.id ?? "");
    if (!byRequest.has(key)) byRequest.set(key, { ...row, source: row.source ?? "android", platform: row.platform ?? "android", migrationSource: "aiUsageLedger" });
  }
  return [...byRequest.values()]
    .map(mapProviderUsage)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function listCameraSessions(limit = 300): Promise<CameraSession[]> {
  const rows = await adminQuery({ from: [{ collectionId: "cameraSessions" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      quality: String(r.quality ?? "standard"),
      seconds: Number(r.seconds) || 0,
      creditsSpent: Number(r.creditsSpent) || 0,
      startedAt: String(r.startedAt ?? ""),
      endedAt: r.endedAt ? String(r.endedAt) : undefined,
    }))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/* -------------------------------------------------------------------------- */
/* AI request idempotency registry                                             */
/* -------------------------------------------------------------------------- */

/**
 * Every metered AI request carries an idempotency key. The key is stored with
 * the request id it minted, so a retry of the same key reuses the same request
 * id — and therefore the same reservation — and can never deduct twice.
 */
export type AiIdempotencyRecord = {
  key: string;
  requestId: string;
  uid: string;
  feature: string;
  reservationId: string | null;
  createdAt: string;
};

function safeKeyPath(key: string): string {
  return key.replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 180);
}

/**
 * Claim an idempotency key. Returns the canonical request id for this key and
 * whether the caller is replaying an already-seen request.
 */
export async function claimAiRequest(input: {
  key: string;
  uid: string;
  feature: string;
  requestId: string;
}): Promise<{ requestId: string; replay: boolean; reservationId: string | null }> {
  const path = `aiIdempotency/${safeKeyPath(`${input.uid}:${input.feature}:${input.key}`)}`;
  return adminAtomicDocuments<{ requestId: string; replay: boolean; reservationId: string | null }>([path], (docs) => {
    const existing = docs[path];
    if (existing?.requestId) {
      if (String(existing.uid ?? "") !== input.uid || String(existing.feature ?? "") !== input.feature) {
        throw new Error("idempotency_key_scope_mismatch");
      }
      return {
        patches: {},
        result: {
          requestId: String(existing.requestId),
          replay: true,
          reservationId: existing.reservationId ? String(existing.reservationId) : null,
        },
      };
    }
    return {
      patches: {
        [path]: {
          key: input.key.slice(0, 180),
          requestId: input.requestId,
          uid: input.uid,
          feature: input.feature,
          reservationId: null,
          createdAt: new Date().toISOString(),
        } as never,
      },
      result: { requestId: input.requestId, replay: false, reservationId: null },
    };
  });
}

/** Attach the reservation to the canonical idempotency record; failures abort the request. */
export async function linkAiRequestReservation(input: {
  key: string;
  uid: string;
  feature: string;
  reservationId: string;
}): Promise<void> {
  const path = `aiIdempotency/${safeKeyPath(`${input.uid}:${input.feature}:${input.key}`)}`;
  await adminUpdateAtomic(path, (current) => {
    if (!current || String(current.uid ?? "") !== input.uid || String(current.feature ?? "") !== input.feature) {
      throw new Error("idempotency_record_not_found");
    }
    if (current.reservationId && String(current.reservationId) !== input.reservationId) {
      throw new Error("idempotency_reservation_conflict");
    }
    return { patch: { reservationId: input.reservationId }, result: undefined };
  });
}

/** Reservation feed used by the background reconciliation worker. */
export async function listChatReservations(limit = 400): Promise<ChatReservation[]> {
  const rows = await adminQuery({ from: [{ collectionId: "chatReservations" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      createdAt: String(r.createdAt ?? ""),
      estimatedCost: Number(r.estimatedCost) || 0,
      finalCost:
        r.finalCost === null || r.finalCost === undefined ? null : Number(r.finalCost) || 0,
      settledAt: r.settledAt ? String(r.settledAt) : null,
      status: (String(r.status ?? "reserved") as ChatReservation["status"]) ?? "reserved",
      requestId: String(r.requestId ?? ""),
      freeEligible: r.freeEligible === true,
      freeConsumed: Number(r.freeConsumed) || 0,
      paidEligible: r.paidEligible === true,
      admin: r.admin === true,
      planIncluded: r.planIncluded === true,
      balanceBefore: Number(r.balanceBefore) || 0,
      modelId: String(r.modelId ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
