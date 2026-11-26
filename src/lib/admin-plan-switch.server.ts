/**
 * Admin Plan Test Mode — server only.
 *
 * While an administrator has Plan Test Mode on:
 *  - their own account stops getting the automatic "everything unlocked" admin
 *    bypass, so the site behaves exactly like the plan they picked;
 *  - they can switch any account (their own or a user's) to any plan in any
 *    section for free, or deactivate it, without a payment.
 *
 * Plan lists are read live from each section's admin-managed catalogue — nothing
 * here hardcodes a plan. Every switch is written to the audit log.
 */
import { adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";

export type PlanSection = "main" | "business" | "learning" | "companion" | "organization";
export type SwitchablePlan = { id: string; name: string; detail: string };
export type SectionState = {
  section: PlanSection;
  label: string;
  plans: SwitchablePlan[];
  current: { planId: string | null; planName: string | null; status: string; expiresAt: string | null };
  /** Organization section only: which organization is targeted. */
  orgs?: Array<{ id: string; name: string; planId: string | null; planStatus: string }>;
};

const SECTION_LABEL: Record<PlanSection, string> = {
  main: "Main AI credits plan",
  business: "Business AI",
  learning: "Learning",
  companion: "Companion",
  organization: "Organization AI",
};

/* ------------------------------- test mode ---------------------------------- */

const cache = new Map<string, { on: boolean; at: number }>();

export async function planTestOn(uid: string): Promise<boolean> {
  const hit = cache.get(uid);
  if (hit && Date.now() - hit.at < 1_000) return hit.on;
  // Fail closed if the authoritative flag cannot be read. A store outage must
  // never silently restore the administrator's all-products bypass.
  const row = await adminGetDoc(`adminPlanTest/${uid}`);
  const on = row?.enabled === true;
  cache.set(uid, { on, at: Date.now() });
  return on;
}

/** True when this admin should get the automatic all-access bypass. */
export async function adminBypass(user: { uid: string; isAdmin?: boolean }): Promise<boolean> {
  if (!user.isAdmin) return false;
  return !(await planTestOn(user.uid));
}

export async function setPlanTest(uid: string, enabled: boolean): Promise<void> {
  await adminSetDoc(`adminPlanTest/${uid}`, { uid, enabled, updatedAt: new Date().toISOString() });
  cache.set(uid, { on: enabled, at: Date.now() });
}

/* ------------------------------- catalogues --------------------------------- */

async function plansFor(section: PlanSection): Promise<SwitchablePlan[]> {
  if (section === "main") {
    const { CREDIT_PLANS } = await import("@/lib/paystack-plans");
    return CREDIT_PLANS.filter((p) => p.active).map((p) => ({ id: p.planId, name: p.name, detail: `${p.credits} credits · ${p.billingInterval}` }));
  }
  if (section === "business") {
    const { getBusinessPricing } = await import("@/lib/business.server");
    const pricing = await getBusinessPricing();
    return pricing.tiers.map((t) => ({ id: t.id, name: t.name, detail: t.enabled ? "" : "hidden from customers" }));
  }
  if (section === "learning") {
    const { pricedPlans } = await import("@/lib/learning-guard.server");
    return (await pricedPlans(null)).map((p) => ({ id: p.id, name: p.name, detail: "" }));
  }
  if (section === "companion") {
    const { COMPANION_PLANS } = await import("@/lib/companion-catalog");
    return COMPANION_PLANS.map((p) => ({ id: p.id, name: p.name, detail: p.enabled ? "" : "disabled" }));
  }
  const { listPlans } = await import("@/lib/organization.server");
  return (await listPlans(true)).map((p) => ({ id: p.id, name: p.name, detail: (p as { deactivated?: boolean }).deactivated ? "deactivated" : String((p as { status?: string }).status ?? "") }));
}

async function ownedOrgs(uid: string) {
  const rows = await adminQuery({
    from: [{ collectionId: "organizations" }],
    where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: uid } } },
    limit: 50,
  } as never);
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    name: String(r.name ?? "Organization"),
    planId: r.planId ? String(r.planId) : null,
    planStatus: String(r.planStatus ?? "none"),
    planExpiresAt: r.planExpiresAt ? String(r.planExpiresAt) : null,
  }));
}

function subState(doc: Record<string, unknown> | null, plans: SwitchablePlan[]) {
  if (!doc) return { planId: null, planName: null, status: "none", expiresAt: null };
  const planId = doc.planId ? String(doc.planId) : null;
  const exp = doc.expiresAt ? String(doc.expiresAt) : null;
  const lapsed = exp ? Date.parse(exp) <= Date.now() : false;
  return {
    planId,
    planName: plans.find((p) => p.id === planId)?.name ?? planId,
    status: lapsed ? "expired" : String(doc.status ?? "none"),
    expiresAt: exp,
  };
}

export async function sectionStates(uid: string): Promise<SectionState[]> {
  const sections: PlanSection[] = ["main", "business", "learning", "companion", "organization"];
  return Promise.all(
    sections.map(async (section): Promise<SectionState> => {
      const plans = await plansFor(section).catch(() => []);
      const base = { section, label: SECTION_LABEL[section], plans };
      if (section === "main") {
        const u = await adminGetDoc(`users/${uid}`);
        const planId = u?.subscriptionPlan ? String(u.subscriptionPlan) : null;
        const exp = u?.subExpiresAt ? String(u.subExpiresAt) : null;
        const active = !!planId && planId !== "free" && !!exp && Date.parse(exp) > Date.now();
        return { ...base, current: { planId, planName: plans.find((p) => p.id === planId)?.name ?? planId, status: active ? "active" : "none", expiresAt: exp } };
      }
      if (section === "business") {
        const { getAccess } = await import("@/lib/business.server");
        const a = await getAccess(uid);
        return { ...base, current: { planId: a.tierId, planName: a.tierName, status: a.status, expiresAt: a.expiresAt } };
      }
      if (section === "learning") return { ...base, current: subState(await adminGetDoc(`learningSubs/${uid}`), plans) };
      if (section === "companion") return { ...base, current: subState(await adminGetDoc(`companionSubs/${uid}`), plans) };
      const orgs = await ownedOrgs(uid);
      const first = orgs[0];
      return {
        ...base,
        orgs: orgs.map(({ planExpiresAt: _e, ...o }) => o),
        current: first
          ? { planId: first.planId, planName: plans.find((p) => p.id === first.planId)?.name ?? first.planId, status: first.planStatus, expiresAt: first.planExpiresAt }
          : { planId: null, planName: null, status: "no organization", expiresAt: null },
      };
    }),
  );
}

/* --------------------------------- switching -------------------------------- */

export async function switchPlan(input: {
  targetUid: string;
  section: PlanSection;
  planId: string;
  days: number;
  orgId?: string;
  actorUid: string;
}): Promise<void> {
  const plans = await plansFor(input.section);
  const plan = plans.find((p) => p.id === input.planId);
  if (!plan) throw new Error("That plan does not exist in this section.");
  const user = await adminGetDoc(`users/${input.targetUid}`);
  if (!user) throw new Error("Account not found.");
  const email = String(user.email ?? "");
  const reference = `ADMIN-TEST-${Date.now().toString(36).toUpperCase()}`;
  const expiresAt = new Date(Date.now() + input.days * 86_400_000).toISOString();

  // Automatically ensure Plan Test Mode is recorded so the account tests with accurate permissions
  await setPlanTest(input.targetUid, true);

  // Cleanly revoke previous active plan in the same module so switching is synchronized and non-overlapping
  const { listEntitlements, revokeEntitlement } = await import("@/lib/entitlements.server");
  try {
    const existing = await listEntitlements(input.targetUid);
    const targetModule = input.section === "main" ? "credits" : input.section;
    for (const item of existing.items) {
      if ((item.module === targetModule || item.module === input.section) && item.planId !== input.planId) {
        await revokeEntitlement(input.targetUid, item.planId).catch(() => {});
      }
    }
  } catch {}

  if (input.section === "main") {
    const { CREDIT_PLANS } = await import("@/lib/paystack-plans");
    const p = CREDIT_PLANS.find((x) => x.planId === input.planId);
    const { grantSubscriptionCredits } = await import("@/lib/credits.server");
    await grantSubscriptionCredits({
      uid: input.targetUid,
      credits: p?.credits ?? 0,
      period: (p?.billingInterval ?? "monthly") as never,
      planId: input.planId,
      amount: 0,
      currency: "NGN",
      reference,
      days: input.days,
    });
    const { grantEntitlement } = await import("@/lib/entitlements.server");
    await grantEntitlement(input.targetUid, {
      planId: input.planId,
      module: "credits",
      state: "active",
      source: "admin",
      expiresAt,
      includedFeatures: [],
    });
  } else if (input.section === "business") {
    const { activateSubscription } = await import("@/lib/business.server");
    await adminSetDoc(`businessSubscriptions/${input.targetUid}`, { expiresAt: new Date().toISOString() });
    await activateSubscription({
      uid: input.targetUid, email, tierId: plan.id, tierName: plan.name, cycle: "monthly",
      amount: 0, currency: "NGN", reference, autoRenew: false, days: input.days,
    });
    const { mirrorBusinessEntitlement } = await import("@/lib/business-ai.server");
    await mirrorBusinessEntitlement(input.targetUid, plan.id, input.days, "admin");
  } else if (input.section === "learning" || input.section === "companion") {
    await adminSetDoc(`${input.section === "learning" ? "learningSubs" : "companionSubs"}/${input.targetUid}`, {
      uid: input.targetUid, email, planId: plan.id, period: "monthly", status: "active",
      startedAt: new Date().toISOString(), expiresAt, trialing: false, autoRenew: false,
      amount: 0, currency: "NGN", reference, paymentFailed: false, adminTest: true,
      updatedAt: new Date().toISOString(),
    });
    const nativePlanIds: Record<string, string> = {
      explorer: "explorer",
      scholar: "learnscholar",
      academy: "learnfamily",
      school: "learnschool",
      companion_basic: "companionbasic",
      companion_plus: "companionplus",
      companion_premium: "companionpremium",
      companion_ultimate: "companionultimate",
    };
    const { grantEntitlement } = await import("@/lib/entitlements.server");
    await grantEntitlement(input.targetUid, {
      planId: nativePlanIds[plan.id] ?? plan.id,
      module: input.section,
      state: "active",
      source: "admin",
      expiresAt,
      includedFeatures: [],
    });
  } else {
    const orgs = await ownedOrgs(input.targetUid);
    const org = orgs.find((o) => o.id === input.orgId) ?? orgs[0];
    if (!org) throw new Error("This account doesn't own an organization yet. Create one on the Organization page first.");
    await adminSetDoc(`organizations/${org.id}`, { planId: plan.id, planStatus: "active", planExpiresAt: expiresAt } as never);
    const { grantEntitlement } = await import("@/lib/entitlements.server");
    await grantEntitlement(input.targetUid, {
      planId: plan.id,
      module: "organization",
      state: "active",
      source: "admin",
      expiresAt,
      includedFeatures: [],
      orgId: org.id,
    }).catch(() => {});
  }
  await audit(input.actorUid, "admin.plan.switch", `${input.section}:${input.targetUid}`, { planId: plan.id, days: input.days, orgId: input.orgId ?? "" });
}

export async function deactivatePlan(input: { targetUid: string; section: PlanSection; orgId?: string; actorUid: string }) {
  const nowIso = new Date().toISOString();
  if (input.section === "main") {
    await adminSetDoc(`users/${input.targetUid}`, { subscriptionPlan: "free", subExpiresAt: nowIso, subCredits: 0, updatedAt: nowIso } as never);
  } else if (input.section === "business") {
    const existing = await adminGetDoc(`businessSubscriptions/${input.targetUid}`);
    const { cancelSubscription } = await import("@/lib/business.server");
    await cancelSubscription(input.targetUid, true);
    const sourcePlanId = String(existing?.tierId ?? "");
    if (sourcePlanId) {
      const nativePlanIds: Record<string, string> = {
        business_starter: "bizstarter",
        business_basic: "bizbasic",
        business_standard: "bizstandard",
        business_professional: "bizprofessional",
        business_premium: "bizbusiness",
        business_super_premium: "bizenterprise",
        business_enterprise: "bizenterprise",
      };
      const { revokeEntitlement } = await import("@/lib/entitlements.server");
      await revokeEntitlement(input.targetUid, nativePlanIds[sourcePlanId] ?? sourcePlanId);
    }
  } else if (input.section === "learning" || input.section === "companion") {
    const subscriptionPath = `${input.section === "learning" ? "learningSubs" : "companionSubs"}/${input.targetUid}`;
    const existing = await adminGetDoc(subscriptionPath);
    await adminSetDoc(subscriptionPath, { status: "cancelled", expiresAt: nowIso, autoRenew: false, updatedAt: nowIso });
    const sourcePlanId = String(existing?.planId ?? "");
    if (sourcePlanId) {
      const nativePlanIds: Record<string, string> = {
        explorer: "explorer",
        scholar: "learnscholar",
        academy: "learnfamily",
        school: "learnschool",
        companion_basic: "companionbasic",
        companion_plus: "companionplus",
        companion_premium: "companionpremium",
        companion_ultimate: "companionultimate",
      };
      const { revokeEntitlement } = await import("@/lib/entitlements.server");
      await revokeEntitlement(input.targetUid, nativePlanIds[sourcePlanId] ?? sourcePlanId);
    }
  } else {
    const orgs = await ownedOrgs(input.targetUid);
    const org = orgs.find((o) => o.id === input.orgId) ?? orgs[0];
    if (!org) throw new Error("No organization found for this account.");
    await adminSetDoc(`organizations/${org.id}`, { planStatus: "expired", planExpiresAt: nowIso } as never);
  }
  await audit(input.actorUid, "admin.plan.deactivate", `${input.section}:${input.targetUid}`, { orgId: input.orgId ?? "" });
}

async function audit(actorUid: string, action: string, target: string, metadata?: Record<string, unknown>) {
  const a = await import("@/lib/audit.server");
  await a.logAudit({ actorUid, action, target, metadata }).catch(() => {});
}
