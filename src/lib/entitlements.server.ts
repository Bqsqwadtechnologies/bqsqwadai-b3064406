/**
 * Server-side entitlement gate (§53, §55).
 *
 * Resolves the caller's live tiers for every product from the database on each
 * call, then answers feature-ID questions from the shared catalogue in
 * `entitlements.ts`. The browser's copy of that catalogue is only used to draw
 * the UI — this module is what decides whether work actually runs.
 *
 * Admin accounts resolve to the maximum tier of every product (test access) and
 * every check is audit-logged when it denies.
 */
import {
  BUSINESS_TIER_ORDER,
  companionTierFor,
  featuresFor,
  requiredStepName,
  upgradePathFor,
  type EntitlementTiers,
  type FeatureId,
} from "@/lib/entitlements";
import { logAudit } from "@/lib/business.server";

export type ResolvedEntitlements = EntitlementTiers & {
  isAdmin: boolean;
  features: FeatureId[];
};

export class EntitlementError extends Error {
  readonly feature: FeatureId;
  readonly requiredPlan: string;
  readonly upgradePath: string;
  constructor(feature: FeatureId) {
    const plan = requiredStepName(feature);
    super(`This capability is available on ${plan}. Upgrade to unlock it.`);
    this.name = "EntitlementError";
    this.feature = feature;
    this.requiredPlan = plan;
    this.upgradePath = upgradePathFor(feature);
  }
}

/**
 * Reads every product's subscription state for one user. Business and Learning
 * are independent: neither grants the other's capabilities.
 */
export async function resolveEntitlements(user: {
  uid: string;
  email: string | null;
  isAdmin?: boolean;
}): Promise<ResolvedEntitlements> {
  const isAdmin = user.isAdmin === true;
  if (isAdmin) {
    const tiers: EntitlementTiers = {
      business: "business_enterprise",
      learning: "enterprise",
      companion: "ultimate",
    };
    return { ...tiers, isAdmin, features: [...featuresFor(tiers)] };
  }

  // A verified Play subscription is a genuine entitlement on the shared
  // account, but it must remain labelled as Google Play in billing history.
  // Resolve it separately and combine access without fabricating a Paystack
  // subscription record.
  const playPlanId = await activePlayPlanId(user.uid);
  const [business, learning, general, companionPlan] = await Promise.all([
    resolveBusinessTier(user.uid, playPlanId),
    resolveLearningTier(user.uid, playPlanId),
    resolveGeneralTier(user.uid),
    resolveCompanionTier(user.uid, playPlanId),
  ]);

  const tiers: EntitlementTiers = {
    business,
    learning,
    companion: companionPlan ?? companionTierFor(general),
  };
  return { ...tiers, isAdmin, features: [...featuresFor(tiers)] };
}

/** Return only a currently verified Google Play plan, never a client claim. */
async function activePlayPlanId(uid: string): Promise<string | null> {
  try {
    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const record = await adminGetDoc(`entitlements/${uid}`);
    if (!record || String(record.source ?? "").toLowerCase() !== "play") return null;
    if (String(record.state ?? "").toLowerCase() !== "active") return null;
    const expiry = record.endDate ? Date.parse(String(record.endDate)) : NaN;
    if (Number.isFinite(expiry) && expiry <= Date.now()) return null;
    return String(record.planId ?? "").trim() || null;
  } catch {
    return null;
  }
}

function businessTierFromPlay(planId: string | null): EntitlementTiers["business"] {
  const map: Record<string, NonNullable<EntitlementTiers["business"]>> = {
    bizstarter: "business_starter",
    bizbasic: "business_basic",
    bizstandard: "business_standard",
    bizprofessional: "business_professional",
    bizbusiness: "business_premium",
    bizenterprise: "business_enterprise",
  };
  return planId ? map[planId.toLowerCase()] ?? null : null;
}

function learningTierFromPlay(planId: string | null): EntitlementTiers["learning"] {
  const map: Record<string, NonNullable<EntitlementTiers["learning"]>> = {
    learnscholar: "scholar",
    learnfamily: "academy",
    learnschool: "school",
  };
  return planId ? map[planId.toLowerCase()] ?? null : null;
}

function companionTierFromPlay(planId: string | null): EntitlementTiers["companion"] | null {
  const map: Record<string, NonNullable<EntitlementTiers["companion"]>> = {
    companionbasic: "basic",
    companionplus: "plus",
    companionpremium: "premium",
    companionultimate: "ultimate",
  };
  return planId ? map[planId.toLowerCase()] ?? null : null;
}

/** Combine website and verified Play access while retaining separate billing records. */
async function resolveCompanionTier(
  uid: string,
  playPlanId: string | null = null,
): Promise<EntitlementTiers["companion"] | null> {
  let websiteTier: EntitlementTiers["companion"] | null = null;
  try {
    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const doc = await adminGetDoc(`companionSubs/${uid}`);
    if (doc && String(doc.status ?? "free") === "active") {
      const expiresAt = String(doc.expiresAt ?? "");
      if (!expiresAt || Date.parse(expiresAt) > Date.now()) {
        const { companionTierForPlan } = await import("@/lib/companion-catalog");
        websiteTier = companionTierForPlan(String(doc.planId ?? ""));
      }
    }
  } catch {
    // A failed provider lookup must not grant access.
  }
  const playTier = companionTierFromPlay(playPlanId);
  const order = ["free", "basic", "plus", "premium", "ultimate"];
  const candidates = [websiteTier, playTier].filter((tier): tier is NonNullable<typeof tier> => tier !== null);
  return candidates.sort((a, b) => order.indexOf(a) - order.indexOf(b)).at(-1) ?? null;
}

async function resolveBusinessTier(
  uid: string,
  playPlanId: string | null = null,
): Promise<EntitlementTiers["business"]> {
  const { getAccess } = await import("@/lib/business.server");
  const access = await getAccess(uid);
  const websiteTier = access.active && access.tierId
    ? access.tierId in (await import("@/lib/entitlements")).BUSINESS_FEATURES
      ? access.tierId as NonNullable<EntitlementTiers["business"]>
      : "business_starter"
    : null;
  const playTier = businessTierFromPlay(playPlanId);
  const candidates = [websiteTier, playTier].filter((tier): tier is NonNullable<typeof tier> => tier !== null);
  return candidates.sort((a, b) => BUSINESS_TIER_ORDER.indexOf(a) - BUSINESS_TIER_ORDER.indexOf(b)).at(-1) ?? null;
}

async function resolveLearningTier(
  uid: string,
  playPlanId: string | null = null,
): Promise<EntitlementTiers["learning"]> {
  const { getEntitlement } = await import("@/lib/learning.server");
  const entitlement = await getEntitlement(uid, false);
  const { LEARNING_FEATURES } = await import("@/lib/entitlements");
  const websiteTier = entitlement.active
    ? entitlement.planId in LEARNING_FEATURES
      ? entitlement.planId as NonNullable<EntitlementTiers["learning"]>
      : "explorer"
    : "explorer";
  const playTier = learningTierFromPlay(playPlanId);
  const order = ["explorer", "scholar", "academy", "school"];
  const candidates = [websiteTier, playTier].filter((tier): tier is NonNullable<typeof tier> => tier !== null);
  return candidates.sort((a, b) => order.indexOf(a) - order.indexOf(b)).at(-1) ?? "explorer";
}

async function resolveGeneralTier(uid: string): Promise<string> {
  try {
    const { getBalance } = await import("@/lib/credits.server");
    const balance = await getBalance(uid);
    const plan = String(balance.plan ?? "free");
    if (plan === "admin") return plan;

    // A stale subscriptionPlan string must not keep premium features unlocked
    // after the server-authoritative subscription period expires. Permanent
    // credit balance remains intact; only the subscription-derived tier falls
    // back to free. Product/plan identifiers are not modified.
    const expiresAt = balance.subscriptionExpiresAt;
    if (!expiresAt || !Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now()) {
      return "free";
    }
    return plan;
  } catch {
    return "free";
  }
}

/** True when the caller may use the capability right now. */
export async function canUse(
  user: { uid: string; email: string | null; isAdmin?: boolean },
  feature: FeatureId,
): Promise<boolean> {
  const resolved = await resolveEntitlements(user);
  return resolved.features.includes(feature);
}

/* ---------------------------- Main AI Pro gate ---------------------------- */

/**
 * MAIN_AI_PRO — the central entitlement premium AI experiences depend on.
 * Administrators always hold it (every advanced capability stays free for
 * testing), and any active paid general/companion/business/learning plan grants
 * it. Existing product rules are untouched: this only answers the question
 * "may this premium experience be activated?".
 */
export type MainAiProAccess = {
  granted: boolean;
  isAdmin: boolean;
  message?: string;
  upgradePath?: string;
  actionLabel?: string;
};

export async function checkMainAiPro(user: {
  uid: string;
  email: string | null;
  isAdmin?: boolean;
}): Promise<MainAiProAccess> {
  const resolved = await resolveEntitlements(user);
  if (resolved.isAdmin) return { granted: true, isAdmin: true };
  const paid =
    Boolean(resolved.business) ||
    (resolved.learning !== null && resolved.learning !== "explorer") ||
    (resolved.companion !== null && resolved.companion !== "free");
  if (paid) return { granted: true, isAdmin: false };
  return { granted: false, isAdmin: false, ...MAIN_AI_PRO_DENIAL };
}

const MAIN_AI_PRO_DENIAL = {
  message: "Main AI Pro is required before this premium AI experience can be activated.",
  upgradePath: "/subscribe",
  actionLabel: "Subscribe to Main AI Pro",
};

/**
 * Companion / Voice AI / Live AI share one gate: Main AI Pro first, then the
 * product's own entitlement. Nothing paid is ever silently activated.
 */
export async function checkPremiumExperience(
  user: { uid: string; email: string | null; isAdmin?: boolean },
  feature: FeatureId,
  productLabel: string,
): Promise<MainAiProAccess> {
  const pro = await checkMainAiPro(user);
  if (!pro.granted) return pro;
  if (pro.isAdmin) return { granted: true, isAdmin: true };
  const allowed = await canUse(user, feature);
  if (allowed) return { granted: true, isAdmin: false };
  return {
    granted: false,
    isAdmin: false,
    message: `${productLabel} requires a ${productLabel} subscription.`,
    upgradePath: "/subscribe",
    actionLabel: `Subscribe to ${productLabel}`,
  };
}

/**
 * Hard gate. Throws `EntitlementError` (with the plan name the UI shows in the
 * upgrade prompt) and writes an audit entry when access is refused.
 */
export async function requireEntitlement(
  user: { uid: string; email: string | null; isAdmin?: boolean },
  feature: FeatureId,
  route: string,
  ip?: string | null,
  resolved?: ResolvedEntitlements,
): Promise<ResolvedEntitlements> {
  const entitlements = resolved ?? (await resolveEntitlements(user));
  if (entitlements.features.includes(feature)) return entitlements;
  await logAudit({
    uid: user.uid,
    email: user.email,
    route,
    ip: ip ?? null,
    kind: "denied_entitlement",
    detail: `feature=${feature} business=${entitlements.business ?? "none"} learning=${
      entitlements.learning ?? "none"
    } companion=${entitlements.companion}`,
  });
  throw new EntitlementError(feature);
}
