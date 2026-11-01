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
  const record: EntitlementPlan = {
    planId: plan.planId,
    module: plan.module,
    state: plan.state || "active",
    source: plan.source || "admin",
    startsAt: plan.startsAt || now,
    expiresAt: plan.expiresAt ?? null,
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
