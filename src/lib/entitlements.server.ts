/**
 * Server-side entitlement gate (§53, §55).
 *
 * Resolves the caller's live tiers for every product from the database on each
 * call, then answers feature-ID questions from the shared catalogue in
 * `entitlements.ts`. The browser's copy of that catalogue is only used to draw
 * the UI — this module is what decides whether work actually runs.
 *
 * Admin accounts resolve to the maximum tier only while their Admin Plan Test
 * Mode is off. When it is on, the administrator is evaluated against the same
 * verified plan records as a regular account.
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
  const { adminBypass } = await import("@/lib/admin-plan-switch.server");
  if (await adminBypass({ uid: user.uid, isAdmin })) {
    const tiers: EntitlementTiers = {
      business: "business_enterprise",
      learning: "enterprise",
      companion: "ultimate",
    };
    return { ...tiers, isAdmin: true, features: [...featuresFor(tiers)] };
  }

  // A verified Play subscription is a genuine entitlement on the shared
  // account, but it must remain labelled as Google Play in billing history.
  // Resolve it separately and combine access without fabricating a Paystack
  // subscription record.
  const playPlanIds = await activePlayPlanIds(user.uid);
  const [business, learning, general, companionPlan] = await Promise.all([
    resolveBusinessTier(user.uid, playPlanIds),
    resolveLearningTier(user.uid, playPlanIds),
    resolveGeneralTier(user.uid),
    resolveCompanionTier(user.uid, playPlanIds),
  ]);

  const tiers: EntitlementTiers = {
    business,
    learning,
    companion: companionPlan ?? companionTierFor(general),
  };
  // In plan-test mode the user is still an administrator, but must not
  // receive the automatic all-products entitlement bypass.
  return { ...tiers, isAdmin: false, features: [...featuresFor(tiers)] };
}

/** Return every currently verified Google Play plan from the shared account record. */
async function activePlayPlanIds(uid: string): Promise<string[]> {
  try {
    const payload = await listEntitlements(uid);
    return payload.items
      .filter((item) =>
        ["play", "google_play", "google_play_aggregate"].includes(
          String(item.source).toLowerCase(),
        ),
      )
      .map((item) => item.planId.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function businessTierFromPlay(planIds: string[]): EntitlementTiers["business"] {
  const map: Record<string, NonNullable<EntitlementTiers["business"]>> = {
    bizstarter: "business_starter",
    bizbasic: "business_basic",
    bizstandard: "business_standard",
    bizprofessional: "business_professional",
    bizbusiness: "business_premium",
    bizenterprise: "business_enterprise",
  };
  return (
    planIds
      .map((id) => map[id.toLowerCase()])
      .filter((tier): tier is NonNullable<typeof tier> => Boolean(tier))
      .sort((a, b) => BUSINESS_TIER_ORDER.indexOf(a) - BUSINESS_TIER_ORDER.indexOf(b))
      .at(-1) ?? null
  );
}

function learningTierFromPlay(planIds: string[]): EntitlementTiers["learning"] {
  const map: Record<string, NonNullable<EntitlementTiers["learning"]>> = {
    explorer: "explorer",
    learnscholar: "scholar",
    learnfamily: "academy",
    learnschool: "school",
  };
  const order = ["explorer", "scholar", "academy", "school"];
  return (
    planIds
      .map((id) => map[id.toLowerCase()])
      .filter((tier): tier is NonNullable<typeof tier> => Boolean(tier))
      .sort((a, b) => order.indexOf(a) - order.indexOf(b))
      .at(-1) ?? null
  );
}

function companionTierFromPlay(planIds: string[]): EntitlementTiers["companion"] | null {
  const map: Record<string, NonNullable<EntitlementTiers["companion"]>> = {
    companionbasic: "basic",
    companionplus: "plus",
    companionpremium: "premium",
    companionultimate: "ultimate",
  };
  const order = ["basic", "plus", "premium", "ultimate"];
  return (
    planIds
      .map((id) => map[id.toLowerCase()])
      .filter((tier): tier is NonNullable<typeof tier> => Boolean(tier))
      .sort((a, b) => order.indexOf(a) - order.indexOf(b))
      .at(-1) ?? null
  );
}

/** Combine website and verified Play access while retaining separate billing records. */
async function resolveCompanionTier(
  uid: string,
  playPlanIds: string[] = [],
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
  const playTier = companionTierFromPlay(playPlanIds);
  const order = ["free", "basic", "plus", "premium", "ultimate"];
  const candidates = [websiteTier, playTier].filter((tier): tier is NonNullable<typeof tier> => tier !== null);
  return candidates.sort((a, b) => order.indexOf(a) - order.indexOf(b)).at(-1) ?? null;
}

async function resolveBusinessTier(
  uid: string,
  playPlanIds: string[] = [],
): Promise<EntitlementTiers["business"]> {
  const { getAccess } = await import("@/lib/business.server");
  const access = await getAccess(uid);
  const websiteTier = access.active && access.tierId
    ? access.tierId in (await import("@/lib/entitlements")).BUSINESS_FEATURES
      ? access.tierId as NonNullable<EntitlementTiers["business"]>
      : "business_starter"
    : null;
  const playTier = businessTierFromPlay(playPlanIds);
  const candidates = [websiteTier, playTier].filter((tier): tier is NonNullable<typeof tier> => tier !== null);
  return candidates.sort((a, b) => BUSINESS_TIER_ORDER.indexOf(a) - BUSINESS_TIER_ORDER.indexOf(b)).at(-1) ?? null;
}

async function resolveLearningTier(
  uid: string,
  playPlanIds: string[] = [],
): Promise<EntitlementTiers["learning"]> {
  const { getEntitlement } = await import("@/lib/learning.server");
  const entitlement = await getEntitlement(uid, false);
  const { LEARNING_FEATURES } = await import("@/lib/entitlements");
  const websiteTier = entitlement.active
    ? entitlement.planId in LEARNING_FEATURES
      ? entitlement.planId as NonNullable<EntitlementTiers["learning"]>
      : "explorer"
    : "explorer";
  const playTier = learningTierFromPlay(playPlanIds);
  const order = ["explorer", "scholar", "academy", "school"];
  const candidates = [websiteTier, playTier].filter((tier): tier is NonNullable<typeof tier> => tier !== null);
  return candidates.sort((a, b) => order.indexOf(a) - order.indexOf(b)).at(-1) ?? "explorer";
}

async function resolveGeneralTier(uid: string): Promise<string> {
  try {
    // Read the server-owned subscription fields directly. getBalance() presents
    // an unlimited synthetic balance to admin accounts, which must not leak
    // into plan-test mode when the administrator is checking a real plan.
    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const profile = await adminGetDoc(`users/${uid}`);
    const plan = String(profile?.subscriptionPlan ?? "free");
    if (!profile || !plan || plan === "admin") return "free";

    // A stale subscriptionPlan string must not keep premium features unlocked
    // after the server-authoritative subscription period expires.
    const expiresAt = typeof profile.subExpiresAt === "string" ? profile.subExpiresAt : "";
    const expiry = Date.parse(expiresAt);
    if (!expiresAt || !Number.isFinite(expiry) || expiry <= Date.now()) return "free";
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

/**
 * Canonical multi-plan entitlements (Prompt I).
 * Writers: grantEntitlement / revokeEntitlement only.
 * Readers: website, Worker, Android app via /api/native/entitlements.
 */
import { adminGetDoc, adminListDocs, adminSetDoc } from "@/lib/firebase-admin.server";

export type EntitlementModule =
  | "business"
  | "enterprise"
  | "learning"
  | "companion"
  | "organization"
  | "credits"
  | string;

export type EntitlementState =
  | "active"
  | "trialing"
  | "grace"
  | "expired"
  | "cancelled";

export type EntitlementSource =
  | "paystack"
  | "google_play"
  | "admin"
  | "contact_sales"
  | string;

export type EntitlementPlan = {
  planId: string;
  module: EntitlementModule;
  state: EntitlementState;
  source: EntitlementSource;
  startsAt: string;
  expiresAt: string | null;
  includedFeatures: string[];
  seats?: number | null;
  orgId?: string | null;
};

export type EntitlementsPayload = {
  items: EntitlementPlan[];
  adminPlanTest: boolean;
  updatedAt: string | null;
};

function isActiveState(state: string, expiresAt: string | null | undefined): boolean {
  if (state !== "active" && state !== "trialing" && state !== "grace") return false;
  if (!expiresAt) return true;
  const t = Date.parse(expiresAt);
  return Number.isFinite(t) ? t > Date.now() : true;
}

function normalizePlan(raw: Record<string, unknown>, planIdFallback: string): EntitlementPlan {
  const planId = String(raw.planId ?? planIdFallback ?? "").trim() || planIdFallback;
  const state = String(raw.state ?? raw.status ?? "expired") as EntitlementState;
  const expiresAt =
    typeof raw.expiresAt === "string" && raw.expiresAt.trim()
      ? raw.expiresAt.trim()
      : null;
  const features = Array.isArray(raw.includedFeatures)
    ? raw.includedFeatures.map((x) => String(x))
    : [];
  return {
    planId,
    module: String(raw.module ?? "business") as EntitlementModule,
    state,
    source: String(raw.source ?? "admin") as EntitlementSource,
    startsAt:
      typeof raw.startsAt === "string" && raw.startsAt
        ? raw.startsAt
        : new Date().toISOString(),
    expiresAt,
    includedFeatures: features,
    seats: typeof raw.seats === "number" ? raw.seats : null,
    orgId: typeof raw.orgId === "string" ? raw.orgId : null,
  };
}

/** Highest active plan for legacy single-field `entitlements/{uid}`. */
function pickLegacyPrimary(items: EntitlementPlan[]): EntitlementPlan | null {
  const active = items.filter((p) => isActiveState(p.state, p.expiresAt));
  if (!active.length) return null;
  const rank = (m: string) => {
    if (m === "enterprise") return 50;
    if (m === "organization") return 40;
    if (m === "business") return 30;
    if (m === "learning") return 20;
    if (m === "companion") return 10;
    return 0;
  };
  return [...active].sort((a, b) => rank(String(b.module)) - rank(String(a.module)))[0] ?? null;
}

export async function listEntitlements(uid: string): Promise<EntitlementsPayload> {
  const rootPath = `entitlements/${uid}`;
  const root = await adminGetDoc(rootPath);
  let items: EntitlementPlan[] = [];

  try {
    const rows = await adminListDocs(`entitlements/${uid}/plans`);
    items = rows.map((row) => normalizePlan(row, String(row.id ?? row.planId ?? "")));
  } catch {
    items = [];
  }

  // Legacy single-doc shape: planId / state / expiresAt on entitlements/{uid}
  if (!items.length && root && (root.planId || root.state || root.status)) {
    items = [normalizePlan(root, String(root.planId ?? "legacy"))];
  }

  const adminTest = await adminGetDoc(`adminPlanTest/${uid}`).catch(() => null);
  const adminPlanTest = !!(adminTest && (adminTest.enabled === true || adminTest.active === true));

  return {
    items: items.filter((p) => isActiveState(p.state, p.expiresAt)),
    adminPlanTest,
    updatedAt: typeof root?.updatedAt === "string" ? root.updatedAt : null,
  };
}

export async function grantEntitlement(
  uid: string,
  plan: Omit<EntitlementPlan, "startsAt"> & { startsAt?: string },
): Promise<EntitlementPlan> {
  const now = new Date().toISOString();
  let expiresAt = plan.expiresAt ?? null;

  if (plan.module === "companion" && plan.planId !== "companionfree" && plan.planId !== "companion_free") {
    const passedExp = plan.expiresAt ? Date.parse(plan.expiresAt) : NaN;
    const nowMs = Date.now();
    const isCenturyExpiry = Number.isFinite(passedExp) && passedExp > nowMs + 5 * 365 * 86_400_000;
    // Use passed expiresAt if valid, in future, and not a century date (e.g. yearly or admin 90-day grant)
    if (Number.isFinite(passedExp) && passedExp > nowMs && !isCenturyExpiry) {
      expiresAt = new Date(passedExp).toISOString();
    } else {
      const isYearly =
        plan.planId.includes("yearly") ||
        plan.planId.includes("annual") ||
        plan.planId.includes("year");
      const durationDays = isYearly ? 365 : 30;
      expiresAt = new Date(nowMs + durationDays * 86_400_000).toISOString();
    }
    const { adminDeleteDoc } = await import("./firebase-admin.server");
    await Promise.all([
      adminDeleteDoc(`entitlements/${uid}/plans/companionfree`).catch(() => {}),
      adminDeleteDoc(`entitlements/${uid}/plans/companion_free`).catch(() => {}),
    ]);
  }

  const record: EntitlementPlan = {
    planId: plan.planId,
    module: plan.module,
    state: plan.state || "active",
    source: plan.source || "admin",
    startsAt: plan.startsAt || now,
    expiresAt,
    includedFeatures: plan.includedFeatures ?? [],
    seats: plan.seats ?? null,
    orgId: plan.orgId ?? null,
  };

  await adminSetDoc(`entitlements/${uid}/plans/${record.planId}`, {
    ...record,
    updatedAt: now,
  });

  const all = await listEntitlements(uid);
  const primary = pickLegacyPrimary(all.items) ?? record;
  await adminSetDoc(`entitlements/${uid}`, {
    planId: primary.planId,
    module: primary.module,
    state: primary.state,
    status: primary.state,
    source: primary.source,
    expiresAt: primary.expiresAt,
    includedFeatures: primary.includedFeatures,
    updatedAt: now,
  });

  return record;
}

export async function revokeEntitlement(uid: string, planId: string): Promise<void> {
  const now = new Date().toISOString();
  await adminSetDoc(`entitlements/${uid}/plans/${planId}`, {
    planId,
    state: "cancelled",
    status: "cancelled",
    updatedAt: now,
  });
  const all = await listEntitlements(uid);
  const primary = pickLegacyPrimary(all.items);
  await adminSetDoc(`entitlements/${uid}`, {
    planId: primary?.planId ?? null,
    module: primary?.module ?? null,
    state: primary?.state ?? "cancelled",
    status: primary?.state ?? "cancelled",
    expiresAt: primary?.expiresAt ?? null,
    includedFeatures: primary?.includedFeatures ?? [],
    updatedAt: now,
  });
}
