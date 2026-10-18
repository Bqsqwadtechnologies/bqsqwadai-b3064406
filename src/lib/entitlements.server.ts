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

  const [business, learning, general, companionPlan] = await Promise.all([
    resolveBusinessTier(user.uid),
    resolveLearningTier(user.uid),
    resolveGeneralTier(user.uid),
    resolveCompanionTier(user.uid),
  ]);

  const tiers: EntitlementTiers = {
    business,
    learning,
    companion: companionPlan ?? companionTierFor(general),
  };
  return { ...tiers, isAdmin, features: [...featuresFor(tiers)] };
}

/** Live Loneliness AI tier, from the user's own companion subscription. */
async function resolveCompanionTier(uid: string): Promise<EntitlementTiers["companion"] | null> {
  try {
    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const doc = await adminGetDoc(`companionSubs/${uid}`);
    if (!doc || String(doc.status ?? "free") !== "active") return null;
    const expiresAt = String(doc.expiresAt ?? "");
    if (expiresAt && Date.parse(expiresAt) <= Date.now()) return null;
    const { companionTierForPlan } = await import("@/lib/companion-catalog");
    return companionTierForPlan(String(doc.planId ?? ""));
  } catch {
    return null;
  }
}

async function resolveBusinessTier(uid: string): Promise<EntitlementTiers["business"]> {
  const { getAccess } = await import("@/lib/business.server");
  const access = await getAccess(uid);
  if (!access.active || !access.tierId) return null;
  const { BUSINESS_FEATURES } = await import("@/lib/entitlements");
  return access.tierId in BUSINESS_FEATURES
    ? (access.tierId as NonNullable<EntitlementTiers["business"]>)
    : "business_starter";
}

async function resolveLearningTier(uid: string): Promise<EntitlementTiers["learning"]> {
  const { getEntitlement } = await import("@/lib/learning.server");
  const entitlement = await getEntitlement(uid, false);
  if (!entitlement.active) return "explorer";
  const { LEARNING_FEATURES } = await import("@/lib/entitlements");
  return entitlement.planId in LEARNING_FEATURES
    ? (entitlement.planId as NonNullable<EntitlementTiers["learning"]>)
    : "explorer";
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
