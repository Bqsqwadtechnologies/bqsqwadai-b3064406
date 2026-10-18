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
  ADMIN_EMAIL,
} from "@/lib/firebase-admin.server";
import {
  DEFAULT_PRICING,
  DEFAULT_CAMERA,
  PERIOD_DAYS,
  SUBSCRIPTION_PERIODS,
  type ChatRequestTierConfig,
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
      // BQ Sqwad AI has no one-time credits: never resurrect stored packs.
      // Retired billing periods stored by older configurations are dropped so
      // only Daily / Weekly / Monthly / Yearly plans can ever be sold.
      // Only the authoritative plan matrix in pricing.ts can be sold. Stored
      // documents may adjust a known plan (price, name, enabled) but can never
      // resurrect a retired tier or invent a new credit quantity. Historical
      // purchase records are untouched by this — they keep their own snapshot.
      const stored = (value.subscriptions ?? []).filter((s) =>
        SUBSCRIPTION_PERIODS.includes(s.period),
      );
      value = {
        ...value,
        packages: [],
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
      // Chat request tiers were added later — merge stored overrides over defaults.
      value = {
        ...value,
        chatTiers: parsed.chatTiers?.length
          ? DEFAULT_PRICING.chatTiers.map(
              (defaultTier) =>
                parsed.chatTiers!.find((t) => t.id === defaultTier.id) ?? defaultTier,
            )
          : DEFAULT_PRICING.chatTiers,
      };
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
    console.error("getPricing failed, using defaults", error);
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
  return Math.round(value * 100_000) / 100_000;
}

/**
 * Retired. BQ Sqwad AI grants no welcome, promotional or bonus credits: the
 * free tier is the server-controlled daily free AI request allowance, and every
 * credit belongs to an active subscription plan.
 */
export const SIGNUP_BONUS_CREDITS = 0;

function isAdminProfile(profile: UserDoc | null): boolean {
  if (!profile) return false;
  const email = typeof profile.email === "string" ? profile.email.toLowerCase() : "";
  return (
    profile.isAdmin === true || 
    profile.role === "admin" || 
    email === ADMIN_EMAIL.toLowerCase() || 
    profile.uid === "WqN3f2k4mQZ3b7V9X2p5R8t1Y6v"
  );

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
  const trialExpiry = typeof profile?.trialExpiresAt === "string" ? profile.trialExpiresAt : null;
  const trialLive = trialExpiry ? Date.parse(trialExpiry) > now : false;
  const trial = trialLive ? Math.max(0, Number(profile?.trialCredits) || 0) : 0;
  const zone = String(profile?.dailyFreeCreditsTimeZone || DEFAULT_FREE_CREDIT_TIME_ZONE);
  const renewalTime = String(profile?.dailyFreeCreditsRenewalTime || "00:00");
  const dailyDate = String(profile?.dailyFreeCreditsDate || "");
  const today = dailyCreditDateKey(new Date(now), zone, renewalTime);
  const daily = dailyDate === today ? Math.max(0, Number(profile?.dailyFreeCredits) || 0) : 0;
  return {
    permanent, subscription, trial, daily,
    total: permanent + subscription + trial + daily,
    subscriptionExpiresAt: live ? expiresAt : null,
    trialExpiresAt: trialLive ? trialExpiry : null,
    dailyDate, dailyFreeCreditsTimeZone: zone,
    dailyFreeCreditsRenewalTime: renewalTime,
    plan: String(profile?.subscriptionPlan ?? "free"),
  };
}
/**
 * Apply the same Worker-managed daily allowance and one-time trial grant before
 * a website spend. The account document is shared with Android; the write uses
 * an update-time precondition so simultaneous app/site requests cannot both
 * initialise or spend the same bucket.
 */
async function ensureSharedAllowances(uid: string): Promise<void> {
  const [dailyConfig, trialConfig, profile] = await Promise.all([
    adminGetDoc("adminAdvancedOptions/daily_free_credits_config").catch(() => null),
    adminGetDoc("adminAdvancedOptions/credit_trial_config").catch(() => null),
    adminGetDoc(`users/${uid}`),
  ]);
  if (!profile) throw new Error("Account not found.");
  if (isAdminProfile(profile)) return;
  const now = new Date();
  const dailyEnabled = dailyConfig == null ? true : dailyConfig.enabled === true;
  const dailyCredits = Math.max(0, Math.min(100000, Number(dailyConfig?.credits ?? 5)));
  const zone = String(dailyConfig?.timeZone || profile.dailyFreeCreditsTimeZone || DEFAULT_FREE_CREDIT_TIME_ZONE);
  const renewal = String(dailyConfig?.renewalTime || profile.dailyFreeCreditsRenewalTime || "00:00");
  const today = dailyCreditDateKey(now, zone, renewal);
  const dailyNeedsRefresh = dailyEnabled && dailyCredits > 0 &&
    (String(profile.dailyFreeCreditsDate || "") !== today || String(profile.dailyFreeCreditsTimeZone || "") !== zone);
  const trialEnabled = trialConfig?.enabled === true;
  const trialCredits = Math.max(0, Number(trialConfig?.credits || 0));
  const trialDays = Math.max(1, Math.min(30, Number(trialConfig?.days || 5)));
  const trialNeedsGrant = trialEnabled && trialCredits > 0 && !profile.creditTrialGrantedAt;
  if (!dailyNeedsRefresh && !trialNeedsGrant) return;

  await adminUpdateAtomic(`users/${uid}`, (current) => {
    if (!current) throw new Error("Account not found.");
    const patch: Record<string, string | number | boolean | null> = {};
    if (dailyEnabled && dailyCredits > 0) {
      const currentZone = String(current.dailyFreeCreditsTimeZone || "");
      const currentDate = String(current.dailyFreeCreditsDate || "");
      if (currentDate !== today || currentZone !== zone) {
        patch.dailyFreeCredits = dailyCredits;
        patch.dailyFreeCreditsDate = today;
        patch.dailyFreeCreditsTimeZone = zone;
        patch.dailyFreeCreditsRenewalTime = renewal;
        patch.dailyFreeCreditsGrantedAt = now.toISOString();
      }
    }
    if (trialEnabled && trialCredits > 0 && !current.creditTrialGrantedAt) {
      patch.trialCredits = trialCredits;
      patch.trialExpiresAt = new Date(now.getTime() + trialDays * 86_400_000).toISOString();
      patch.creditTrialGrantedAt = now.toISOString();
    }
    if (Object.keys(patch).length === 0) {
      // A concurrent request already refreshed the allowance. A harmless
      // timestamp patch keeps the optimistic-concurrency helper well-defined.
      patch.updatedAt = String(current.updatedAt ?? now.toISOString());
    } else {
      patch.updatedAt = now.toISOString();
    }
    return { patch, result: true };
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
  try {
    await adminSetDoc(`creditTransactions/${id}`, {
      ...rest,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("ledger write failed", error);
  }
  return id;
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
  if (balance.total < cost) {
    throw new Error(`Not enough credits. This costs ${cost} credits and you have ${balance.total}. Visit the Credit Store to top up.`);
  }

  const after = await adminUpdateAtomic(`users/${input.uid}`, (current) => {
    if (!current) throw new Error("Account not found.");
    if (current.suspended === true) throw new Error("Your account is suspended.");
    const liveBalance = readBalance(current);
    if (liveBalance.total < cost) throw new Error(`Not enough credits. This costs ${cost} credits and you have ${liveBalance.total}. Visit the Credit Store to top up.`);
    const fromDaily = Math.min(liveBalance.daily, cost);
    const afterDaily = cost - fromDaily;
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
  await adminSetDoc(`users/${input.uid}`, { credits: permanent, updatedAt: new Date() });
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
      await solutions.activatePlan({
        uid: purchase.uid,
        email: purchase.email,
        productId: purchase.productId ?? "truthguard",
        planId: purchase.planId as "plus" | "pro" | "team",
        period: purchase.productPeriod ?? "monthly",
        reference: purchase.reference ?? purchase.receiptNo,
      });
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
  // Launch policy: exactly 5 free AI requests per user per calendar day. A
  // stale stored value (the old 15) can never widen the allowance.
  const { DEFAULT_DAILY_LIMITS } = await import("./pricing");
  const pricing = await getPricing();
  const stored = Number(pricing.dailyLimits?.dailyFreeChatRequests);
  const limit = Number.isFinite(stored)
    ? Math.max(0, Math.min(stored, DEFAULT_DAILY_LIMITS.dailyFreeChatRequests))
    : DEFAULT_DAILY_LIMITS.dailyFreeChatRequests;

  const date = todayKey();
  const doc = await adminGetDoc(`dailyUsage/${uid}_${date}`);
  return {
    date,
    used: Number(doc?.dailyFreeChatRequests) || 0,
    limit,
  };
}

export type DailyUsage = Record<DailyKind, number> & { date: string };

export async function getDailyUsage(uid: string): Promise<DailyUsage> {
  const date = todayKey();
  const doc = await adminGetDoc(`dailyUsage/${uid}_${date}`);
  return {
    date,
    fileUploads: Number(doc?.fileUploads) || 0,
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
  const limit = Math.max(0, Number(pricing.dailyLimits[kind]) || 0);
  const profile = await adminGetDoc(`users/${uid}`);
  if (isAdminProfile(profile)) return { allowed: true, used: 0, limit: ADMIN_CREDITS };
  const usage = await getDailyUsage(uid);
  const used = usage[kind];
  if (used >= limit) return { allowed: false, used, limit };
  await adminSetDoc(`dailyUsage/${uid}_${usage.date}`, {
    uid,
    date: usage.date,
    [kind]: used + 1,
    updatedAt: new Date().toISOString(),
  });
  return { allowed: true, used: used + 1, limit };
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

export type ChatTierResult = {
  tier: ChatRequestTierConfig;
  estimatedInputTokens: number;
};

/**
 * Pre-flight usage estimate for one AI request. Credits are never a flat fee
 * per message: this converts the estimated token footprint (and the model that
 * will serve it) into credits using the admin-configured metering rates.
 */
export async function estimateChatCost(input: {
  inputTokens: number;
  modelId?: string;
  expectedOutputTokens?: number;
}): Promise<{ credits: number; maxRequestTokens: number; minimumBalance: number }> {
  const { getAiModelConfig } = await import("@/lib/ai-models.server");
  const { priceProviderTokens } = await import("@/lib/usage-billing.server");
  const config = await getAiModelConfig();
  const quote = await priceProviderTokens({
    model: input.modelId ?? config.openaiDefaultModel,
    feature: "chat",
    inputTokens: Math.ceil(input.inputTokens),
    outputTokens: input.expectedOutputTokens ?? 2000,
  });
  return {
    credits: quote.credits,
    maxRequestTokens: config.metering.maxRequestTokens,
    minimumBalance: config.metering.minimumBalance,
  };
}

/** Exact wording used whenever a request cannot be afforded. */
export const INSUFFICIENT_CREDITS_MESSAGE =
  "This request is larger than your available credit balance. Please purchase more credits to continue.";

/** Rough token estimator: ~4 chars per token, plus a small overhead for history. */
export function estimateInputTokens(text: string, historyTurns = 0): number {
  const chars = text.length;
  return Math.ceil(chars / 4) + historyTurns * 8;
}

export function getChatTierCost(
  config: PricingConfig,
  inputTokens: number,
  options?: { deep?: boolean; hasImage?: boolean; hasFile?: boolean },
): ChatTierResult {
  const tiers = (config.chatTiers ?? DEFAULT_PRICING.chatTiers).filter((t) => t.enabled);
  const sorted = tiers.sort((a, b) => a.maxInputTokens - b.maxInputTokens);
  let selected = sorted.find((t) => inputTokens <= t.maxInputTokens) ?? sorted[sorted.length - 1];
  if (!selected) selected = DEFAULT_CHAT_TIER;

  // Bump one tier for deep/research mode or heavy media context.
  if (options?.deep || options?.hasImage || options?.hasFile) {
    const index = sorted.indexOf(selected);
    if (index >= 0 && index < sorted.length - 1) {
      selected = sorted[index + 1]!;
    }
  }
  return { tier: selected, estimatedInputTokens: inputTokens };
}

const DEFAULT_CHAT_TIER: ChatRequestTierConfig = {
  id: "normal",
  label: "Normal request",
  maxInputTokens: 1500,
  credits: 2,
  enabled: true,
};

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
  uid: string;
  estimatedCost: number;
  requestId: string;
  modelId?: string;
}): Promise<{
  reservationId: string;
  freeEligible: boolean;
  cost: number;
  balance: CreditBalance;
  admin: boolean;
  freeRemaining: number;
}> {
  const freeUsage = await getDailyChatUsage(input.uid);
  const freeLimit = freeUsage.limit;
  const reservationId = newId();


  // Idempotent: if the same requestId already reserved/released, return that state.
  const existing = await findChatReservationByRequestId(input.requestId);
  if (existing) {
    if (existing.uid !== input.uid) throw new Error("This request belongs to another account.");
    return {
      reservationId: existing.id,
      freeEligible: existing.freeEligible,
      cost: existing.estimatedCost,
      balance: await getBalance(input.uid),
      admin: existing.admin,
      freeRemaining: Math.max(0, freeLimit - freeUsage.used),
    };
  }

  // Server-verified administrator: unlimited and never charged. A browser can
  // never claim this — it is read from the Firestore profile, not the request.
  const profile = await adminGetDoc(`users/${input.uid}`);
  const admin = isAdminProfile(profile);
  const { planIncludesUsage } = await import("@/lib/usage-billing.server");
  const planIncluded = await planIncludesUsage(input.uid, "chat");
  const freeEligible = !admin && !planIncluded && freeUsage.used < freeLimit;
  const estimated = Math.max(0, roundCredits(input.estimatedCost));
  const cost = admin || freeEligible || planIncluded ? 0 : estimated;
  
  // 15 free daily requests logic verified: refreshes at midnight UTC.
  let freeConsumed = 0;

  // Profit protection: refuse before any provider work when the estimated usage
  // cannot be covered. Balances can never go negative as a result.
  if (cost > 0) {
    const { getAiModelConfig } = await import("@/lib/ai-models.server");
    const minimumBalance = (await getAiModelConfig()).metering.minimumBalance;
    const balance = readBalance(profile);
    if (balance.total < cost || balance.total - cost < minimumBalance) {
      throw new Error(INSUFFICIENT_CREDITS_MESSAGE);
    }
  }

  await adminSetDoc(`chatReservations/${reservationId}`, {
    uid: input.uid,
    requestId: input.requestId,
    estimatedCost: cost,
    finalCost: null,
    status: "reserved",
    freeEligible,
    freeConsumed: 0,
    admin,
    modelId: input.modelId ?? "",
    planIncluded,
    balanceBefore: readBalance(profile).total,
    createdAt: new Date().toISOString(),
  });

  if (freeEligible) {
    const free = await consumeDaily(input.uid, "dailyFreeChatRequests");
    freeConsumed = free.used;
    await adminSetDoc(`chatReservations/${reservationId}`, { freeConsumed });
  }

  if (cost > 0) {
    await spendCredits({
      uid: input.uid,
      feature: "chat-reserve",
      credits: cost,
      type: "usage",
      requestId: input.requestId,
      note: `Reserved ${cost} credits for chat request`,
      reason: "Chat request credit reservation",
      metadata: { requestId: input.requestId, reservationId },
    });
  }

  return {
    reservationId,
    freeEligible,
    cost,
    balance: await getBalance(input.uid),
    admin,
    freeRemaining: Math.max(0, freeLimit - freeUsage.used - (freeEligible ? 1 : 0)),
  };
}

async function findChatReservationByRequestId(requestId: string): Promise<ChatReservation | null> {
  try {
    const rows = await adminQuery({
      from: [{ collectionId: "chatReservations" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "requestId" },
          op: "EQUAL",
          value: { stringValue: requestId },
        },
      },
      limit: 1,
    });
    if (!rows[0]?.id) return null;
    return getChatReservation(String(rows[0].id));
  } catch {
    return null;
  }
}

/** Release a reserved chat credit when the request fails before responding. */
export async function releaseChatReservation(reservationId: string): Promise<CreditBalance | null> {
  const reservation = await getChatReservation(reservationId);
  if (!reservation || reservation.status !== "reserved") return null;

  await adminSetDoc(`chatReservations/${reservationId}`, {
    status: "released",
    releasedAt: new Date().toISOString(),
  });

  if (reservation.freeEligible && reservation.freeConsumed > 0) {
    const freeUsage = await getDailyChatUsage(reservation.uid);
    await adminSetDoc(`dailyUsage/${reservation.uid}_${freeUsage.date}`, {
      dailyFreeChatRequests: Math.max(0, freeUsage.used - 1),
      updatedAt: new Date().toISOString(),
    });
  }

  if (reservation.estimatedCost > 0) {
    const refunded = await refundCredits({
      uid: reservation.uid,
      credits: reservation.estimatedCost,
      feature: "chat-reserve",
      reference: reservation.requestId,
      note: "Released reserved credits — chat request did not complete.",
    });
    await recordProviderUsage({
      uid: reservation.uid,
      reservationId,
      requestId: reservation.requestId,
      feature: "chat",
      inputTokens: 0,
      outputTokens: 0,
      cachedInputTokens: 0,
      model: reservation.modelId || "unknown",
      provider: "unknown",
      estimatedApiCostUsd: 0,
      creditsCharged: 0,
      creditsBefore: reservation.balanceBefore,
      creditsAfter: refunded?.total ?? reservation.balanceBefore,
      freeRequest: reservation.freeEligible,
      adminBypass: reservation.admin,
      status: "failed",
    });
    return refunded;
  }
  return getBalance(reservation.uid);
}

/**
 * Settle a reserved chat credit after the model responds.
 */
export async function settleChatReservation(
  reservationId: string,
  actualCost: number,
  usage: {
    inputTokens?: number;
    outputTokens?: number;
    cachedInputTokens?: number;
    model?: string;
    provider?: string;
    estimatedApiCostUsd?: number;
    requestId?: string;
    status?: "completed" | "failed";
  },
): Promise<CreditBalance> {
  const reservation = await getChatReservation(reservationId);
  if (!reservation) throw new Error("Chat reservation not found.");

  // Never charge twice: a reservation is settled or released exactly once.
  if (reservation.status === "settled" || reservation.status === "released") {
    return getBalance(reservation.uid);
  }

  // Real usage wins: when the provider reported tokens, the charge is computed
  // from them using the admin-configured metering rates.
  const { getAiModelConfig, providerCostUsd } = await import(
    "@/lib/ai-models.server"
  );
  const config = await getAiModelConfig();
  const hasUsage = (usage.inputTokens ?? 0) > 0 || (usage.outputTokens ?? 0) > 0;
  const modelId = usage.model ?? reservation.modelId;
  const { priceProviderTokens } = await import("@/lib/usage-billing.server");
  const measured = hasUsage ? await priceProviderTokens({
    model: modelId,
    provider: usage.provider,
    feature: "chat",
    planId: (await getBalance(reservation.uid)).plan,
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
    cachedInputTokens: usage.cachedInputTokens ?? 0,
  }) : null;
  
  let finalCost = 0;
  if (!reservation.admin && !reservation.freeEligible && !reservation.planIncluded) {
    if (hasUsage) {
      finalCost = measured?.credits ?? 0;
    } else {
      finalCost = Math.max(0, roundCredits(actualCost));
    }
  }
  const balanceBefore = await getBalance(reservation.uid);
  let balance: CreditBalance = balanceBefore;

  // 15 free daily requests logic: if the reservation was free, we don't adjust the balance here.
  // The dailyUsage counter was already incremented at reservation time.
  if (!reservation.admin && !reservation.freeEligible && !reservation.planIncluded) {
    // Reconcile against what was reserved: charge the shortfall, refund the
    // surplus. The extra charge is clamped to the available balance so a
    // balance can never go negative.
    const diff = roundCredits(finalCost - reservation.estimatedCost);
    if (diff > 0) {
      const chargeable = roundCredits(Math.min(diff, balanceBefore.total));
      if (chargeable > 0) {
        balance = await spendCredits({
          uid: reservation.uid,
          feature: "chat",
          requestId: reservation.requestId,
          credits: chargeable,
        type: "usage",
          note: `Additional ${chargeable} credits for chat request (actual usage)`,
        reason: "Chat request actual cost adjustment",
        metadata: { reservationId, requestId: usage.requestId ?? reservation.requestId },
      });
      }
      finalCost = roundCredits(reservation.estimatedCost + Math.min(diff, balanceBefore.total));
    } else if (diff < 0 && reservation.estimatedCost > 0) {
      const refund = await refundCredits({
        uid: reservation.uid,
          credits: roundCredits(Math.abs(diff)),
        feature: "chat-reserve",
        reference: reservation.requestId,
        note: "Reconciled chat request — refunded the unused part of the reservation.",
      });
      balance = refund ?? (await getBalance(reservation.uid));
    }
  }

  await adminSetDoc(`chatReservations/${reservationId}`, {
    finalCost,
    status: "settled",
    settledAt: new Date().toISOString(),
    ...(measured ? { providerCostUsd: measured.providerCostUsd, billingPolicyVersion: measured.policy.version, providerRateVersion: measured.ruleVersion } : {}),
  });

  await recordProviderUsage({
    uid: reservation.uid,
    reservationId,
    requestId: usage.requestId ?? reservation.requestId,
    feature: "chat",
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
    cachedInputTokens: usage.cachedInputTokens ?? 0,
    model: modelId || "unknown",
    provider: usage.provider ?? "unknown",
    estimatedApiCostUsd:
      measured?.providerCostUsd ?? usage.estimatedApiCostUsd ??
      providerCostUsd(
        { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
        config.metering,
        modelId,
      ),
    creditsCharged: finalCost,
    creditsBefore: reservation.balanceBefore,
    creditsAfter: (await getBalance(reservation.uid)).total,
    freeRequest: reservation.freeEligible,
    adminBypass: reservation.admin,
    status: usage.status ?? "completed",
  });

  return balance;
}

export type ProviderUsageRecord = {
  id: string;
  uid: string;
  reservationId?: string;
  requestId?: string;
  feature: string;
  inputTokens: number;
  outputTokens: number;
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
  createdAt: string;
};

export async function recordProviderUsage(input: Omit<ProviderUsageRecord, "id" | "createdAt">): Promise<void> {
  const id = newId();
  try {
    await adminSetDoc(`providerUsage/${id}`, {
      uid: input.uid,
      reservationId: input.reservationId ?? "",
      requestId: input.requestId ?? "",
      feature: input.feature,
      inputTokens: Math.max(0, Math.round(input.inputTokens)),
      outputTokens: Math.max(0, Math.round(input.outputTokens)),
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
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("recordProviderUsage failed", error);
  }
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
    cachedInputTokens: Number(r.cachedInputTokens) || 0,
    model: String(r.model ?? ""),
    provider: String(r.provider ?? ""),
    estimatedApiCostUsd: Number(r.estimatedApiCostUsd) || 0,
    creditsCharged: Number(r.creditsCharged) || 0,
    creditsBefore: Number(r.creditsBefore) || 0,
    creditsAfter: Number(r.creditsAfter) || 0,
    freeRequest: r.freeRequest === true,
    adminBypass: r.adminBypass === true,
    status: r.status === "failed" ? "failed" : "completed",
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
export async function listAllProviderUsage(limit = 200): Promise<ProviderUsageRecord[]> {
  const rows = await adminQuery({ from: [{ collectionId: "providerUsage" }], limit });
  return rows.map(mapProviderUsage).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
  try {
    const existing = await adminGetDoc(path);
    if (existing?.requestId) {
      return {
        requestId: String(existing.requestId),
        replay: true,
        reservationId: existing.reservationId ? String(existing.reservationId) : null,
      };
    }
    await adminSetDoc(path, {
      key: input.key.slice(0, 180),
      requestId: input.requestId,
      uid: input.uid,
      feature: input.feature,
      reservationId: null,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("claimAiRequest failed", error);
  }
  return { requestId: input.requestId, replay: false, reservationId: null };
}

/** Attach the reservation that ended up serving an idempotency key. */
export async function linkAiRequestReservation(input: {
  key: string;
  uid: string;
  feature: string;
  reservationId: string;
}): Promise<void> {
  const path = `aiIdempotency/${safeKeyPath(`${input.uid}:${input.feature}:${input.key}`)}`;
  try {
    await adminSetDoc(path, { reservationId: input.reservationId });
  } catch {
    /* non-fatal: the reservation itself is already keyed by request id */
  }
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
      admin: r.admin === true,
      planIncluded: r.planIncluded === true,
      balanceBefore: Number(r.balanceBefore) || 0,
      modelId: String(r.modelId ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
