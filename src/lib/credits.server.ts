/**
 * Server-side credit engine.
 *
 * Firestore collections
 *  - users/{uid}               permanent credits, subscription credits, one-time welcome grant and plan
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
  /** True only for purchased/active subscription credits, not welcome credits. */
  hasPurchasedCredits: boolean;
  welcomeGrantReceived: boolean;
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

/** New accounts receive two permanent welcome credits exactly once. */
export const SIGNUP_BONUS_CREDITS = 2;
const WELCOME_CREDIT_POLICY_START = Date.parse("2026-11-12T00:00:00.000Z");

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

function adminBalance(): CreditBalance {
  return {
    permanent: ADMIN_CREDITS, subscription: 0, trial: 0, daily: 0,
    total: ADMIN_CREDITS, hasPurchasedCredits: true, welcomeGrantReceived: false,
    subscriptionExpiresAt: null, trialExpiresAt: null, dailyDate: "",
    dailyFreeCreditsTimeZone: DEFAULT_FREE_CREDIT_TIME_ZONE,
    dailyFreeCreditsRenewalTime: "00:00", plan: "admin",
  };
}

function readBalance(profile: UserDoc | null): CreditBalance {
  const now = Date.now();
  const permanent = Math.max(0, Number(profile?.credits) || 0);
  const expiresAt = typeof profile?.subExpiresAt === "string" ? profile.subExpiresAt : null;
  const live = expiresAt ? Date.parse(expiresAt) > now : false;
  const subscription = live ? Math.max(0, Number(profile?.subCredits) || 0) : 0;
  // Historical trial fields remain stored, but are not spendable.
  const trial = 0;
  const zone = String(profile?.dailyFreeCreditsTimeZone || DEFAULT_FREE_CREDIT_TIME_ZONE);
  const renewalTime = String(profile?.dailyFreeCreditsRenewalTime || "00:00");
  const daily = 0;
  const hasPurchasedCredits = profile?.hasEverPurchasedCredits === true || live ||
    subscription > 0 || (permanent > 0 && !profile?.welcomeCreditsGrantedAt);
  return {
    permanent, subscription, trial, daily,
    total: permanent + subscription,
    hasPurchasedCredits,
    welcomeGrantReceived: Boolean(profile?.welcomeCreditsGrantedAt),
    subscriptionExpiresAt: live ? expiresAt : null,
    trialExpiresAt: null,
    dailyDate: "", dailyFreeCreditsTimeZone: zone,
    dailyFreeCreditsRenewalTime: renewalTime,
    plan: String(profile?.subscriptionPlan ?? "free"),
  };
}
/** Retire legacy daily-credit fields and preserve historical purchase markers. */
async function ensureSharedAllowances(uid: string): Promise<void> {
  const profile = await adminGetDoc(`users/${uid}`);
  if (!profile) throw new Error("Account not found.");
  let hasPaidHistory = profile.hasEverPurchasedCredits === true || profile.hasEverSubscribed === true ||
    (String(profile.subscriptionPlan || "free").toLowerCase() !== "free" && String(profile.subscriptionPlan || "").length > 0);
  if (!hasPaidHistory && profile.dailyFreeCreditsEligibilityChecked !== true) {
    try {
      const [purchases, playPurchases] = await Promise.all([
        adminQuery({ from: [{ collectionId: "purchases" }], where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } }, limit: 20 }),
        adminQuery({ from: [{ collectionId: "playPurchases" }], where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } }, limit: 20 }),
      ]);
      hasPaidHistory = purchases.some((p) => p.status === "completed" && ["package", "subscription"].includes(String(p.kind || ""))) ||
        playPurchases.some((p) => p.verified === true && ["inapp", "subs"].includes(String(p.productType || "")));
    } catch { /* Existing paid markers remain authoritative if history is unavailable. */ }
  }
  if (
    Number(profile.dailyFreeCredits || 0) === 0 &&
    !String(profile.dailyFreeCreditsDate || "") &&
    profile.dailyFreeCreditsEligibilityChecked === true &&
    (!hasPaidHistory || profile.hasEverPurchasedCredits === true)
  ) return;
  await adminUpdateAtomic(`users/${uid}`, current => {
    if (!current) throw new Error("Account not found.");
    return {
      patch: {
        dailyFreeCredits: 0,
        dailyFreeCreditsDate: "",
        dailyFreeCreditsRetiredAt: current.dailyFreeCreditsRetiredAt || new Date().toISOString(),
        dailyFreeCreditsEligibilityChecked: true,
        ...(hasPaidHistory ? { hasEverPurchasedCredits: true } : {}),
      },
      result: undefined,
    };
  });
}

export async function getBalance(uid: string): Promise<CreditBalance> {
  // Retire any legacy daily bucket before returning the shared balance.
  await ensureSharedAllowances(uid);
  const profile = await adminGetDoc(`users/${uid}`);
  const { adminBypass } = await import("@/lib/admin-plan-switch.server");
  return await adminBypass({ uid, isAdmin: isAdminProfile(profile) })
    ? adminBalance()
    : readBalance(profile);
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
 * Grant the fixed two-credit welcome balance only to Firebase Auth accounts
 * created after the policy rollout. The shared receipt and ledger are written
 * atomically so website and Worker claims cannot double-grant the same user.
 */
export async function ensureSignupBonus(input: {
  uid: string;
  createdAt: string | null;
  email?: string | null;
}): Promise<CreditBalance> {
  const createdAtMs = Number(input.createdAt) > 0
    ? Number(input.createdAt)
    : Date.parse(String(input.createdAt || ""));
  if (!Number.isFinite(createdAtMs) || createdAtMs < WELCOME_CREDIT_POLICY_START) {
    return getBalance(input.uid);
  }
  const userPath = `users/${input.uid}`;
  const grantPath = `welcomeCreditGrants/${input.uid}`;
  const ledgerPath = `creditTransactions/welcome_${input.uid}`;
  await adminAtomicDocuments([userPath, grantPath, ledgerPath], (docs) => {
    const profile = docs[userPath];
    if (!profile || docs[grantPath] || profile.welcomeCreditsGrantedAt || isAdminProfile(profile)) {
      return { patches: {}, result: false };
    }
    const before = readBalance(profile);
    const nextPermanent = roundCredits(before.permanent + SIGNUP_BONUS_CREDITS);
    const now = new Date().toISOString();
    return {
      patches: {
        [userPath]: {
          uid: input.uid,
          credits: nextPermanent,
          dailyFreeCredits: 0,
          dailyFreeCreditsDate: "",
          dailyFreeCreditsRetiredAt: now,
          welcomeCreditsGrantedAt: now,
          welcomeCreditPolicyVersion: 1,
          subscriptionPlan: String(profile?.subscriptionPlan || "free"),
          email: String(profile?.email || input.email || ""),
          ...(!profile?.createdAt ? { createdAt: new Date(createdAtMs).toISOString() } : {}),
          updatedAt: now,
        },
        [grantPath]: {
          uid: input.uid,
          credits: SIGNUP_BONUS_CREDITS,
          policyVersion: 1,
          authCreatedAt: new Date(createdAtMs).toISOString(),
          grantedAt: now,
          source: "new_account_signup",
        },
        [ledgerPath]: {
          uid: input.uid,
          type: "grant",
          feature: "welcome_credit",
          credits: SIGNUP_BONUS_CREDITS,
          balanceBefore: before.permanent + before.subscription,
          balanceAfter: before.permanent + before.subscription + SIGNUP_BONUS_CREDITS,
          note: "One-time new-account welcome credits",
          source: "system",
          platform: "shared",
          policyVersion: 1,
          createdAt: now,
        },
      },
      result: true,
    };
  });
  return getBalance(input.uid);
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
  balanceBefore?: number;
  requestedCredits?: number;
  source?: string;
  platform?: string;
  status?: string;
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

type AtomicCreditMovementInput = {
  uid: string;
  ledgerId: string;
  type: LedgerType;
  feature: string;
  credits: number;
  note?: string;
  reason?: string;
  amount?: number;
  currency?: string;
  reference?: string;
  adminUid?: string;
  adminEmail?: string;
  relatedTransactionId?: string;
  metadata?: string;
  requestId?: string;
  ledgerCredits?: (before: CreditBalance, after: CreditBalance) => number;
  updateBalance: (profile: UserDoc, balance: CreditBalance) => {
    patch: Record<string, unknown>;
    after: CreditBalance;
  };
};

/** Balance and ledger are committed together; stable IDs make retries idempotent. */
async function applyAtomicCreditMovement(input: AtomicCreditMovementInput): Promise<CreditBalance> {
  const userPath = `users/${input.uid}`;
  const ledgerPath = `creditTransactions/${input.ledgerId}`;
  return adminAtomicDocuments<CreditBalance>([userPath, ledgerPath], (docs) => {
    const profile = docs[userPath] as UserDoc | null;
    if (!profile) throw new Error("Account not found.");
    const existing = docs[ledgerPath];
    if (existing) {
      const sameMovement =
        String(existing.uid ?? "") === input.uid &&
        String(existing.type ?? "") === input.type &&
        String(existing.feature ?? "") === input.feature &&
        Number(existing.requestedCredits ?? existing.credits ?? 0) === input.credits &&
        String(existing.reference ?? "") === String(input.reference ?? "") &&
        String(existing.requestId ?? "") === String(input.requestId ?? "");
      if (sameMovement) return { patches: {}, result: readBalance(profile) };
      throw new Error("credit_ledger_id_conflict");
    }
    const before = readBalance(profile);
    const movement = input.updateBalance(profile, before);
    const now = new Date().toISOString();
    const ledger = {
      uid: input.uid, type: input.type, feature: input.feature,
      credits: input.ledgerCredits ? input.ledgerCredits(before, movement.after) : input.credits,
      requestedCredits: input.credits, balanceBefore: before.total, balanceAfter: movement.after.total,
      amount: input.amount, currency: input.currency, reference: input.reference,
      note: input.note, reason: input.reason, adminUid: input.adminUid,
      adminEmail: input.adminEmail, relatedTransactionId: input.relatedTransactionId,
      metadata: input.metadata, requestId: input.requestId,
      source: "web", platform: "web", createdAt: now,
    };
    return {
      patches: {
        [userPath]: { ...movement.patch, updatedAt: now } as never,
        [ledgerPath]: ledger as never,
      },
      result: movement.after,
    };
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
  customerId: string;
  accountId: string;
  externalId: string;
  phone: string;
  subscriptionPlan: string;
  suspended: boolean;
  credits: number;
  subCredits: number;
  subExpiresAt: string | null;
  createdAt: string;
};

function mapUserSummary(r: Record<string, unknown>, uid?: string): AdminUserSummary {
  return {
    uid: String(uid ?? r.id ?? r.uid ?? r.firebaseUid ?? ""),
    userId: String(r.userId ?? ""),
    email: String(r.email ?? ""),
    fullName: String(r.fullName ?? ""),
    customerId: String(r.customerId ?? ""),
    accountId: String(r.accountId ?? ""),
    externalId: String(r.externalId ?? r.uuid ?? ""),
    phone: String(r.phone ?? r.phoneNumber ?? ""),
    subscriptionPlan: String(r.subscriptionPlan ?? "free"),
    suspended: r.suspended === true,
    credits: Number(r.credits) || 0,
    subCredits: Number(r.subCredits) || 0,
    subExpiresAt: r.subExpiresAt ? String(r.subExpiresAt) : null,
    createdAt: String(r.createdAt ?? ""),
  };
}

/**
 * Find accounts by Firebase UID/document ID, email, BQ user ID, UUID,
 * customer/account/external ID, phone or name. Exact indexed lookups run first;
 * a bounded profile scan supports partial matches without exposing the full
 * user directory to the client.
 */
export async function findUsers(query: string, limit = 20): Promise<AdminUserSummary[]> {
  const term = query.trim();
  if (!term) return [];
  const found = new Map<string, AdminUserSummary>();

  // Firebase UID is normally the users/{uid} document ID.
  const byId = await adminGetDoc(`users/${term}`).catch(() => null);
  if (byId) found.set(term, mapUserSummary(byId, term));

  const exactFields = [
    "email", "userId", "customerId", "accountId", "externalId",
    "uuid", "firebaseUid", "phone", "phoneNumber",
  ] as const;
  for (const field of exactFields) {
    const value = field === "email" ? term.toLowerCase()
      : field === "userId" ? term.toUpperCase()
      : term;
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
      // Optional identifiers may not exist or be indexed in older profiles.
    }
  }

  if (found.size < limit) {
    const lower = term.toLowerCase();
    try {
      const rows = await adminQuery({ from: [{ collectionId: "users" }], limit: 400 });
      for (const row of rows) {
        const summary = mapUserSummary(row);
        const haystack = [
          summary.email, summary.fullName, summary.userId, summary.uid,
          summary.customerId, summary.accountId, summary.externalId, summary.phone,
        ].join(" ").toLowerCase();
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
/**
 * Record a team-pool spend in creditTransactions. The team pool balance itself
 * is debited by teams.server.debitTeamCredits; this keeps one audit trail.
 */
export async function recordTeamPoolSpend(input: {
  uid: string;
  teamId: string;
  feature: string;
  credits: number;
  teamBalanceAfter: number;
  requestId: string;
  note?: string;
}): Promise<string> {
  return writeLedger({
    uid: input.uid,
    type: "spend",
    feature: input.feature,
    credits: roundCredits(input.credits),
    balanceAfter: input.teamBalanceAfter,
    note: input.note ?? `Team credits (${input.teamId})`,
    metadata: JSON.stringify({ billingSource: "team", teamId: input.teamId }),
    requestId: input.requestId,
    ledgerId: `team_spend_${safeKeyPath(`${input.teamId}:${input.feature}:${input.requestId}`)}`,
  });
}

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
  const { adminBypass } = await import("@/lib/admin-plan-switch.server");
  const admin = await adminBypass({ uid: input.uid, isAdmin: isAdminProfile(profile) });
  const balance = readBalance(profile);
  if (cost === 0) return admin ? adminBalance() : balance;

  if (admin) {
    const testMode = await getAdminTestMode();
    await writeLedger({
      uid: input.uid, type: input.type ?? "spend", feature: input.feature,
      credits: 0, balanceAfter: balance.total,
      note: input.note ? `${input.note} (admin${testMode.enabled ? " test mode" : ""}, not charged)` : `admin${testMode.enabled ? " test mode" : ""}, not charged`,
      reason: input.reason ?? "Administrator bypass — feature testing",
      requestId: input.requestId,
      ledgerId: input.requestId ? `admin_spend_${safeKeyPath(`${input.uid}:${input.feature}:${input.requestId}`)}` : undefined,
    });
    await recordProviderCost({ uid: input.uid, feature: input.feature, creditsWaived: cost, testMode: testMode.enabled, note: input.note });
    const { logAudit } = await import("@/lib/audit.server");
    await logAudit({
      actorUid: input.uid, actorEmail: typeof profile.email === "string" ? profile.email : null,
      action: "credits.admin_bypass", target: input.feature, amount: cost,
      metadata: { note: input.note, testMode: testMode.enabled },
    });
    return adminBalance();
  }

  await ensureSharedAllowances(input.uid);
  const ledgerId = input.requestId
    ? `spend_${safeKeyPath(`${input.uid}:${input.feature}:${input.requestId}`)}`
    : newId();
  const after = await applyAtomicCreditMovement({
    uid: input.uid, ledgerId, type: input.type ?? "spend", feature: input.feature,
    credits: -cost, note: input.note, reason: input.reason, requestId: input.requestId,
    metadata: JSON.stringify({ ...(input.metadata ?? {}), sharedBalance: true }).slice(0, 2000),
    updateBalance: (_current, liveBalance) => {
      const spendable = liveBalance.permanent + liveBalance.subscription;
      if (spendable < cost) {
        throw new Error(`Not enough credits. This operation costs ${cost} credits and your available balance is ${spendable}. Visit the Credit Store to top up.`);
      }
      const fromSubscription = Math.min(liveBalance.subscription, cost);
      const fromPermanent = cost - fromSubscription;
      const next: CreditBalance = {
        ...liveBalance, subscription: liveBalance.subscription - fromSubscription,
        permanent: liveBalance.permanent - fromPermanent, total: liveBalance.total - cost,
      };
      return {
        patch: {
          credits: next.permanent, subCredits: next.subscription,
          dailyFreeCredits: 0, dailyFreeCreditsDate: "",
          dailyFreeCreditsTimeZone: liveBalance.dailyFreeCreditsTimeZone,
          dailyFreeCreditsRenewalTime: liveBalance.dailyFreeCreditsRenewalTime,
        },
        after: next,
      };
    },
  });
  void import("@/lib/alerts.server").then((m) => m.checkLowCredits(input.uid, after.total)).catch(() => undefined);
  return after;
}

/** Retired compatibility API: daily free credits can no longer be spent. */
export async function spendDailyFreeCredit(_input: { uid: string; feature: string; note?: string }): Promise<CreditBalance> {
  throw new Error("Daily free credits have ended. Use your one-time welcome credits or add credits to continue.");
}

/** Daily-free credits are retired; failed operations have no daily bucket to restore. */
export async function refundDailyFreeCredit(_input: { uid: string; feature: string; note?: string }): Promise<void> {
  return;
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
  ledgerId?: string;
}): Promise<CreditBalance> {
  const amount = Math.max(0, roundCredits(input.credits));
  const type = input.type ?? "grant";
  const ledgerId = input.ledgerId ?? (input.reference
    ? `grant_${safeKeyPath(`${input.uid}:${type}:${input.feature}:${input.reference}`)}`
    : newId());
  const after = await applyAtomicCreditMovement({
    uid: input.uid, ledgerId, type, feature: input.feature, credits: amount,
    amount: input.amount, currency: input.currency, reference: input.reference,
    note: input.note, reason: input.reason, adminUid: input.adminUid,
    adminEmail: input.adminEmail, relatedTransactionId: input.relatedTransactionId,
    updateBalance: (_profile, balance) => {
      const permanent = roundCredits(balance.permanent + amount);
      return {
        patch: {
          credits: permanent,
          ...(type === "purchase" ? { hasEverPurchasedCredits: true, dailyFreeCredits: 0, dailyFreeCreditsDate: "" } : {}),
        },
        after: { ...balance, permanent, total: permanent + balance.subscription + balance.trial + balance.daily },
      };
    },
  });
  const { logAudit } = await import("@/lib/audit.server");
  await logAudit({
    actorUid: input.adminUid ?? input.uid,
    actorEmail: input.adminEmail ?? null,
    action: `credits.${type}`, target: `users/${input.uid}`, amount,
    metadata: {
      feature: input.feature, reference: input.reference, note: input.note,
      reason: input.reason, relatedTransactionId: input.relatedTransactionId,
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
  const type = input.type ?? "remove";
  const feature = input.feature ?? "admin-adjustment";
  const ledgerId = input.ledgerId ?? (input.relatedTransactionId
    ? `remove_${safeKeyPath(`${input.uid}:${input.relatedTransactionId}`)}`
    : newId());
  const after = await applyAtomicCreditMovement({
    uid: input.uid, ledgerId, type, feature, credits: -amount,
    ledgerCredits: (before, after) => -Math.max(0, before.total - after.total),
    note: input.note, reason: input.reason, adminUid: input.adminUid,
    adminEmail: input.adminEmail, relatedTransactionId: input.relatedTransactionId,
    updateBalance: (_profile, balance) => {
      const fromPermanent = Math.min(balance.permanent, amount);
      const fromSubscription = Math.min(balance.subscription, amount - fromPermanent);
      const permanent = balance.permanent - fromPermanent;
      const subscription = balance.subscription - fromSubscription;
      return {
        patch: { credits: permanent, subCredits: subscription },
        after: { ...balance, permanent, subscription, total: balance.total - fromPermanent - fromSubscription },
      };
    },
  });
  const { logAudit } = await import("@/lib/audit.server");
  await logAudit({
    actorUid: input.adminUid ?? input.uid,
    actorEmail: input.adminEmail ?? null,
    action: `credits.${type}`, target: `users/${input.uid}`,
    amount: Math.min(amount, after.total + amount),
    metadata: { note: input.note, reason: input.reason, relatedTransactionId: input.relatedTransactionId },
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
  days?: number;
}): Promise<CreditBalance> {
  const reference = String(input.reference || "").trim();
  if (!reference) throw new Error("subscription_reference_required");
  const ledgerId = `subscription_${safeKeyPath(`${input.uid}:${reference}`)}`;
  const days = input.days && input.days > 0 ? input.days : PERIOD_DAYS[input.period];
  const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
  const credits = Math.max(0, Math.round(input.credits));
  return applyAtomicCreditMovement({
    uid: input.uid, ledgerId, type: "purchase",
    feature: `subscription:${input.planId}`, credits,
    amount: input.amount, currency: input.currency, reference,
    note: `Subscription credits expire ${expiresAt.slice(0, 10)}`,
    updateBalance: (_profile, balance) => {
      const subCredits = balance.subscription + credits;
      return {
        patch: {
          subCredits, subExpiresAt: expiresAt, subscriptionPlan: input.planId,
          hasEverPurchasedCredits: true, dailyFreeCredits: 0,
          dailyFreeCreditsDate: "", subscriptionPeriod: input.period,
        },
        after: {
          ...balance, subscription: subCredits, total: balance.permanent + subCredits,
          subscriptionExpiresAt: expiresAt, plan: input.planId,
        },
      };
    },
  });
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
  // Compatibility DTO only: there is no recurring free-message pool.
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
    balance.hasPurchasedCredits || Boolean(balance.subscriptionExpiresAt) || planIncluded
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
  /** Legacy compatibility field; new reservations are never free-eligible. */
  freeEligible: boolean;
  /** Legacy compatibility field; always zero under the one-time welcome policy. */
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
 * New-account welcome credits are part of the permanent balance; recurring
 * daily-free buckets and network-based daily claims are retired.
 */
export async function reserveChatCredits(input: {
  uid: string; estimatedCost: number; requestId: string; modelId?: string; purchasedOnly?: boolean; platform?: string; feature?: string;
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
  let hasFreeMonthlyQuota = false;
  if (input.feature === "lifematters" || input.feature === "learning") {
    try {
      const { hasRemainingFreeMonthlyQuota } = await import("@/lib/monthly-quota.server");
      hasFreeMonthlyQuota = await hasRemainingFreeMonthlyQuota(input.uid, input.feature as "lifematters" | "learning");
    } catch {}
  }
  // Free monthly quota no longer zeroes the hold: a turn can run past the
  // remaining allowance. The estimate is held (capped at the spendable balance
  // while free tokens remain, so a zero-balance user can still use them) and
  // settlement charges only the billable overage and refunds the rest.
  const estimate = admin || planIncluded ? 0 : Math.max(0, roundCredits(input.estimatedCost));
  let cost = estimate;

  await adminAtomicDocuments([userPath, path, ledger], docs => {
    const current = docs[userPath];
    if (!current || current.suspended === true) throw new Error("Account unavailable.");
    if (docs[path]) throw Object.assign(new Error("This chat request was already received. Wait for it to finish; do not resend it."), { status: 409 });
    const balance = readBalance({ ...current, isAdmin: false, role: "user", email: "", uid: "" });
    const paidCredits = balance.subscription + balance.permanent;
    const paidEligible = balance.hasPurchasedCredits || Boolean(balance.subscriptionExpiresAt) || planIncluded;
    const spendable = paidCredits;
    if (hasFreeMonthlyQuota) cost = roundCredits(Math.max(0, Math.min(estimate, spendable)));
    if (!admin && spendable < cost) {
      const reason = !isFreeModel && !paidEligible
        ? "BQ-Codron requires purchased or active subscription credits. One-time welcome credits are available for BQ-7-Star."
        : (input.purchasedOnly ? "out_of_credits" : INSUFFICIENT_CREDITS_MESSAGE);
      throw Object.assign(new Error(reason), { status: 402, safeError: input.purchasedOnly ? "out_of_credits" : undefined });
    }
    const daily = 0;
    const subscription = Math.min(balance.subscription, cost);
    const permanent = roundCredits(cost - subscription);
    const now = new Date().toISOString();
    const patches: Record<string, Record<string, unknown>> = {
      [userPath]: {
        dailyFreeCredits: 0,
        dailyFreeCreditsDate: "",
        subCredits: roundCredits(balance.subscription - subscription),
        credits: roundCredits(balance.permanent - permanent),
      },
      [path]: {
        uid: input.uid, requestId: input.requestId, estimatedCost: cost,
        finalCost: null, status: "reserved", freeEligible: false, freeConsumed: 0,
        admin, planIncluded, modelId: input.modelId ?? "",
        freeMonthlyQuotaEligible: hasFreeMonthlyQuota,
        feature: input.feature ?? null,
        balanceBefore: balance.total, createdAt: now, paidEligible,
        platform: input.platform === "android" ? "android" : "web",
        buckets: { daily, subscription, permanent },
        dailyDate: "", subExpiresAt: balance.subscriptionExpiresAt,
      },
      [ledger]: {
        uid: input.uid, type: "usage", feature: "chat-reserve",
        credits: -cost, balanceAfter: roundCredits(balance.total - cost),
        requestId: input.requestId, source: "web",
        platform: input.platform === "android" ? "android" : "web",
        createdAt: now,
      },
    };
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
  /** Server-selected consumer feature and pricing mode; never taken from the browser. */
  consumerFeature?: string; pricingMode?: string;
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
        consumerFeature: usage.consumerFeature,
        pricingMode: usage.pricingMode,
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
  const { consumerFeature: _feature, pricingMode: _mode, ...usageRecord } = usage;
  return finishChatReservation(id, measured?.credits ?? 0, "settled", { ...usageRecord,
    estimatedApiCostUsd: measured?.providerCostUsd ?? 0, billingPolicyVersion: 0,
    providerRateVersion: measured?.ruleVersion ?? "unreported",
    ...(measured && measured.modeMultiplier !== 1
      ? { pricingMode: measured.pricingMode, modeMultiplier: measured.modeMultiplier, modeConfigVersion: measured.modeConfigVersion, baseCredits: measured.baseCredits }
      : {}) });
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
