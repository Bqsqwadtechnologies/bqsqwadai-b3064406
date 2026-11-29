/**
 * Server-side subscription, entitlement and usage engine for the specialist
 * BQ Sqwad AI products (TruthGuard AI and the products that follow it).
 *
 * Everything here is derived on the SERVER from Firestore records written only
 * by the verified payment paths and by authenticated administrators. Clients
 * can never pass in a plan, a usage count or an "unlocked" flag.
 */
import { adminGetDoc, adminSetDoc, adminQuery } from "./firebase-admin.server";
import {
  planById,
  productById,
  type SolutionPeriod,
  type SolutionPlanId,
} from "./solutions-catalog";

const PERIOD_DAYS: Record<SolutionPeriod, number> = { monthly: 30, yearly: 365 };

export type SolutionSubscription = {
  uid: string;
  productId: string;
  planId: SolutionPlanId;
  period: SolutionPeriod;
  status: "free" | "active" | "expired" | "cancelled";
  startedAt: string;
  expiresAt: string;
  /** Checks used in the current usage window. */
  used: number;
  usageResetAt: string;
};

function docPath(uid: string, productId: string) {
  return `solutionSubs/${uid}__${productId}`;
}

function freeSub(uid: string, productId: string): SolutionSubscription {
  return {
    uid,
    productId,
    planId: "free",
    period: "monthly",
    status: "free",
    startedAt: "",
    expiresAt: "",
    used: 0,
    usageResetAt: new Date().toISOString(),
  };
}

/** True when the stored usage window is older than 30 days. */
function windowExpired(resetAt: string): boolean {
  const at = Date.parse(resetAt);
  return !Number.isFinite(at) || Date.now() - at > 30 * 86_400_000;
}

export async function getSubscription(
  uid: string,
  productId: string,
): Promise<SolutionSubscription> {
  const doc = await adminGetDoc(docPath(uid, productId));
  const free = freeSub(uid, productId);
  const expiresAt = String(doc?.expiresAt ?? "");
  const stored = String(doc?.status ?? "free") as SolutionSubscription["status"];
  const expired = expiresAt ? !Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now() : true;
  const resetAt = String(doc?.usageResetAt ?? new Date().toISOString());
  const fresh = windowExpired(resetAt);
  let best: SolutionSubscription = doc ? {
    uid,
    productId,
    planId: (String(doc.planId ?? "free") as SolutionPlanId) ?? "free",
    period: (String(doc.period ?? "monthly") as SolutionPeriod) ?? "monthly",
    status: expired && stored === "active" ? "expired" : stored,
    startedAt: String(doc.startedAt ?? ""),
    expiresAt,
    used: fresh ? 0 : Number(doc.used) || 0,
    usageResetAt: fresh ? new Date().toISOString() : resetAt,
  } : free;

  // Google Play purchases are written to the shared canonical entitlement
  // collection. Read those verified rows as well so website-only product
  // dashboards (TruthGuard and Life Mathis) honour an app subscription.
  const nativePlanIds: Record<string, Record<string, SolutionPlanId>> = {
    truthguard: { tgplus: "plus", tgpro: "pro", tgteam: "team" },
    lifematters: { lmstandard: "plus", lmultimate: "pro" },
  };
  const rank: Record<SolutionPlanId, number> = { free: 0, plus: 1, pro: 2, team: 3 };
  for (const [nativeId, solutionPlanId] of Object.entries(nativePlanIds[productId] ?? {})) {
    const entitlement = await adminGetDoc(`entitlements/${uid}/plans/${nativeId}`).catch(() => null);
    if (!entitlement || String(entitlement.source ?? "") !== "google_play") continue;
    const state = String(entitlement.state ?? entitlement.status ?? "").toLowerCase();
    const externalExpiry = String(entitlement.expiresAt ?? "");
    if (!["active", "trialing", "grace"].includes(state) || !externalExpiry ||
        !Number.isFinite(Date.parse(externalExpiry)) || Date.parse(externalExpiry) <= Date.now()) continue;
    if (rank[solutionPlanId] < rank[best.planId] ||
        (rank[solutionPlanId] === rank[best.planId] && best.status === "active" && Date.parse(best.expiresAt || "0") >= Date.parse(externalExpiry))) continue;
    best = {
      ...best,
      planId: solutionPlanId,
      period: "monthly",
      status: "active",
      startedAt: String(entitlement.startsAt ?? best.startedAt),
      expiresAt: externalExpiry,
      used: best.planId === solutionPlanId ? best.used : 0,
      usageResetAt: best.planId === solutionPlanId ? best.usageResetAt : new Date().toISOString(),
    };
  }
  return best;
}

export type SolutionEntitlement = {
  productId: string;
  planId: SolutionPlanId;
  planName: string;
  /** A paid plan is active (the free tier is usable but not "active"). */
  active: boolean;
  isAdmin: boolean;
  checksPerMonth: number;
  used: number;
  remaining: number;
  expiresAt: string;
  status: SolutionSubscription["status"];
};

export async function getEntitlement(
  uid: string,
  productId: string,
  isAdmin = false,
): Promise<SolutionEntitlement> {
  const sub = await getSubscription(uid, productId);
  const paid = sub.status === "active";
  const plan = planById(productId, paid ? sub.planId : "free");
  if (isAdmin) {
    return {
      productId,
      planId: "team",
      planName: "Admin (all features)",
      active: true,
      isAdmin: true,
      checksPerMonth: -1,
      used: sub.used,
      remaining: 1_000_000,
      expiresAt: "2999-12-31T00:00:00.000Z",
      status: "active",
    };
  }
  const allowance = plan?.checksPerMonth ?? 0;
  return {
    productId,
    planId: (paid ? sub.planId : "free") as SolutionPlanId,
    planName: plan?.name ?? "Free",
    active: paid,
    isAdmin: false,
    checksPerMonth: allowance,
    used: sub.used,
    remaining: allowance < 0 ? 1_000_000 : Math.max(0, allowance - sub.used),
    expiresAt: sub.expiresAt,
    status: sub.status,
  };
}

export async function activatePlan(input: {
  uid: string;
  email?: string;
  productId: string;
  planId: SolutionPlanId;
  period: SolutionPeriod;
  reference?: string;
}): Promise<SolutionSubscription> {
  if (!productById(input.productId)) throw new Error("Unknown product.");
  if (!planById(input.productId, input.planId)) throw new Error("Unknown plan.");
  const current = await getSubscription(input.uid, input.productId);
  const base =
    current.status === "active" && current.expiresAt && Date.parse(current.expiresAt) > Date.now()
      ? Date.parse(current.expiresAt)
      : Date.now();
  const expiresAt = new Date(base + PERIOD_DAYS[input.period] * 86_400_000).toISOString();
  const record = {
    uid: input.uid,
    email: input.email ?? "",
    productId: input.productId,
    planId: input.planId,
    period: input.period,
    status: "active" as const,
    startedAt: current.startedAt || new Date().toISOString(),
    expiresAt,
    // A plan change starts a fresh allowance window.
    used: current.planId === input.planId ? current.used : 0,
    usageResetAt:
      current.planId === input.planId ? current.usageResetAt : new Date().toISOString(),
    reference: input.reference ?? "",
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc(docPath(input.uid, input.productId), record);

  const nativePlanIds: Record<string, Record<string, string>> = {
    truthguard: { plus: "tgplus", pro: "tgpro", team: "tgteam" },
    lifematters: { plus: "lmstandard", pro: "lmultimate", standard: "lmstandard", ultimate: "lmultimate" },
  };
  const modules: Record<string, string> = {
    truthguard: "truthguard",
    lifematters: "life-mathis",
  };
  const canonicalPlanId = nativePlanIds[input.productId]?.[input.planId] ?? input.planId;
  const canonicalModule = modules[input.productId] ?? input.productId;
  if (canonicalPlanId && canonicalPlanId !== "free") {
    try {
      const { grantEntitlement } = await import("./entitlements.server");
      await grantEntitlement(input.uid, {
        planId: canonicalPlanId,
        module: canonicalModule,
        state: "active",
        includedFeatures: [],
        source: "website",
        startsAt: record.startedAt,
        expiresAt: record.expiresAt,
      });
    } catch {
      /* canonical plan sync is best effort */
    }
  }

  try {
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: input.uid,
      action: "solution.activate",
      target: `${input.productId}:${input.planId}`,
      metadata: { period: input.period, reference: input.reference ?? "" },
    });
  } catch {
    /* audit is best-effort */
  }
  const { reference: _r, email: _e, updatedAt: _u, ...rest } = record;
  return { ...rest };
}

export async function cancelPlan(uid: string, productId: string): Promise<void> {
  const local = await adminGetDoc(docPath(uid, productId));
  await adminSetDoc(docPath(uid, productId), {
    status: "cancelled",
    cancelledAt: new Date().toISOString(),
  });
  const nativePlanIds: Record<string, Record<string, string>> = {
    truthguard: { plus: "tgplus", pro: "tgpro", team: "tgteam" },
    lifematters: { plus: "lmstandard", pro: "lmultimate" },
  };
  const modules: Record<string, string> = {
    truthguard: "truthguard",
    lifematters: "life-mathis",
  };
  const localPlanId = String(local?.planId ?? "");
  const canonicalPlanId = nativePlanIds[productId]?.[localPlanId] ?? localPlanId;
  const canonical = canonicalPlanId
    ? await adminGetDoc(`entitlements/${uid}/plans/${canonicalPlanId}`).catch(() => null)
    : null;
  // A website cancellation must never revoke a Google Play subscription that
  // is still active in the Play Store; that provider is cancelled separately.
  if (modules[productId] && canonicalPlanId && canonicalPlanId !== "free" &&
      canonical && String(canonical.source ?? "") !== "google_play") {
    const { revokeEntitlement } = await import("./entitlements.server");
    await revokeEntitlement(uid, canonicalPlanId);
  }
}

/**
 * Consume one unit of the caller's monthly allowance. Throws a friendly error
 * when the allowance is exhausted, so no work is done for free.
 */
export async function consumeCheck(
  uid: string,
  productId: string,
  isAdmin = false,
): Promise<SolutionEntitlement> {
  const entitlement = await getEntitlement(uid, productId, isAdmin);
  if (isAdmin || entitlement.checksPerMonth < 0) return entitlement;
  if (entitlement.remaining <= 0) {
    throw new Error(
      entitlement.active
        ? "You have used this month's allowance for this plan. Upgrade to keep going."
        : "You have used your 5 free checks this month. Subscribe to keep checking claims.",
    );
  }
  const sub = await getSubscription(uid, productId);
  await adminSetDoc(docPath(uid, productId), {
    uid,
    productId,
    used: sub.used + 1,
    usageResetAt: sub.usageResetAt,
    lastUsedAt: new Date().toISOString(),
  });
  return { ...entitlement, used: entitlement.used + 1, remaining: entitlement.remaining - 1 };
}

/** Refund one unit of allowance when a check fails after being counted. */
export async function refundCheck(uid: string, productId: string): Promise<void> {
  const sub = await getSubscription(uid, productId);
  if (sub.used <= 0) return;
  await adminSetDoc(docPath(uid, productId), { used: Math.max(0, sub.used - 1) });
}

/** Admin overview of every specialist-product subscriber. */
export async function listSubscriptions(limit = 500) {
  try {
    const rows = await adminQuery({ from: [{ collectionId: "solutionSubs" }], limit });
    return rows.map((r) => ({
      uid: String(r.uid ?? ""),
      email: String(r.email ?? ""),
      productId: String(r.productId ?? ""),
      planId: String(r.planId ?? "free"),
      period: String(r.period ?? "monthly"),
      status: String(r.status ?? "free"),
      used: Number(r.used) || 0,
      expiresAt: String(r.expiresAt ?? ""),
    }));
  } catch (error) {
    console.error("listSubscriptions failed");
    return [];
  }
}
