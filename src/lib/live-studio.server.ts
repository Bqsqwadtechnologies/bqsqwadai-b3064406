/** Organization AI Studio engine (server only). */
import { adminDeleteDoc, adminGetDoc, adminListDocs, adminSetDoc, type VerifiedUser } from "@/lib/firebase-admin.server";
import { OrgAccessError, planStateFor, requireMembership } from "@/lib/organization.server";
import type { OrgPermission } from "@/lib/organization-schema";
import { baseStudioRole, blankLowerThird, type StudioAddon, type StudioPlanLimits, type StudioRole, type StudioWorkspace } from "@/lib/studio-schema";

const parse = <T>(v: unknown, fb: T): T => {
  if (typeof v !== "string" || !v) return fb;
  try { return JSON.parse(v) as T; } catch { return fb; }
};

export async function getWorkspace(orgId: string, orgName: string): Promise<StudioWorkspace> {
  const d = await adminGetDoc(`studioWorkspaces/${orgId}`);
  return {
    orgId,
    name: String(d?.name ?? orgName),
    logoUrl: String(d?.logoUrl ?? ""),
    isReligious: d?.isReligious === true,
    theme: d?.theme === "light" ? "light" : "dark",
    operators: parse(d?.operators, [] as string[]),
    viewers: parse(d?.viewers, [] as string[]),
    saved: parse(d?.saved, []),
    program: parse(d?.program, []),
    media: parse(d?.media, []),
    cameras: parse(d?.cameras, []),
    outputs: parse(d?.outputs, []),
    lowerThird: { ...blankLowerThird(), ...parse(d?.lowerThird, {}) },
    watchPageEnabled: d?.watchPageEnabled === true,
    givingUrl: String(d?.givingUrl ?? ""),
    prayerUrl: String(d?.prayerUrl ?? ""),
    updatedAt: String(d?.updatedAt ?? ""),
  };
}

export async function saveWorkspace(ws: StudioWorkspace) {
  await adminSetDoc(`studioWorkspaces/${ws.orgId}`, {
    orgId: ws.orgId,
    name: ws.name,
    logoUrl: ws.logoUrl,
    isReligious: ws.isReligious,
    theme: ws.theme,
    operators: JSON.stringify(ws.operators),
    viewers: JSON.stringify(ws.viewers),
    saved: JSON.stringify(ws.saved),
    program: JSON.stringify(ws.program),
    media: JSON.stringify(ws.media),
    cameras: JSON.stringify(ws.cameras),
    outputs: JSON.stringify(ws.outputs ?? []),
    lowerThird: JSON.stringify(ws.lowerThird),
    watchPageEnabled: ws.watchPageEnabled,
    givingUrl: ws.givingUrl,
    prayerUrl: ws.prayerUrl,
    updatedAt: new Date().toISOString(),
  } as never, false);
}

export type StudioAccess = Awaited<ReturnType<typeof requireStudio>>;

/**
 * Membership + plan + studio role. `need` is the minimum studio role.
 * Super Admins (platform) are treated as owners.
 */
export async function requireStudio(user: VerifiedUser, orgId: string, need: StudioRole, feature = "studio_live") {
  const m = await requireMembership(user, orgId, "org.read" as OrgPermission);
  const ws = await getWorkspace(orgId, m.org.name);
  let role: StudioRole = user.isSuperAdmin ? "owner" : baseStudioRole(m.role);
  const ids = [user.uid, (user.email ?? "").toLowerCase()];
  if (role !== "owner" && ws.operators.some((o) => ids.includes(o.toLowerCase()))) role = "operator";
  const rank = { viewer: 0, operator: 1, owner: 2 } as const;
  if (rank[role] < rank[need]) throw new OrgAccessError(`This needs the ${need === "owner" ? "Organization Owner" : "Studio Operator"} role.`);
  const plan = await planStateFor(m.org);
  const features = plan.active ? plan.features : [];
  const limits = plan.plan ? await getLimits(plan.plan.id) : null;
  const { getAccount, getSettings } = await import("@/lib/studio-payg.server");
  const [acct, pset] = await Promise.all([getAccount(orgId), getSettings()]);
  const payg = acct.mode === "payg" && pset.enabled;
  if (payg) {
    // Pay-as-you-go: every studio feature is available and charged per use.
    return { ...m, ws, studioRole: role, features: [feature], limits: null, planName: "Pay-As-You-Go" };
  }
  if (!features.includes(feature)) {
    throw new OrgAccessError(plan.active ? "Your organization's plan doesn't include this studio feature yet." : plan.reason ?? "An active plan is required.");
  }
  return { ...m, ws, studioRole: role, features, limits, planName: plan.plan?.name ?? "" };
}

/** Soft read used to render the studio shell (never throws on plan issues). */
export async function studioState(user: VerifiedUser, orgId: string) {
  const m = await requireMembership(user, orgId, "org.read" as OrgPermission);
  const ws = await getWorkspace(orgId, m.org.name);
  let role: StudioRole = user.isSuperAdmin ? "owner" : baseStudioRole(m.role);
  const ids = [user.uid, (user.email ?? "").toLowerCase()];
  if (role !== "owner" && ws.operators.some((o) => ids.includes(o.toLowerCase()))) role = "operator";
  const plan = await planStateFor(m.org);
  const limits = plan.plan ? await getLimits(plan.plan.id) : null;
  return {
    org: { id: m.org.id, name: m.org.name, industry: m.org.industry },
    role,
    ws,
    plan: { active: plan.active, name: plan.plan?.name ?? "", reason: plan.reason, features: plan.active ? plan.features : [] },
    limits,
    addons: (await listAddons()).filter((a) => a.active),
    payg: await (async () => {
      const p = await import("@/lib/studio-payg.server");
      const [acct, set, rates] = await Promise.all([p.getAccount(orgId), p.getSettings(), p.listRates()]);
      return {
        available: set.enabled && !!set.currency,
        mode: acct.mode,
        balance: acct.balance,
        currency: set.currency,
        minDeposit: set.minDeposit,
        depositPresets: set.depositPresets,
        rates: rates.filter((r) => r.active),
        // Test Mode is admin-only: never reveal it to organization users.
        testMode: user.isAdmin || user.isSuperAdmin ? acct.testMode : false,
      };
    })(),
  };
}

/* ------------------------- admin: limits & add-ons ------------------------- */

export async function getLimits(planId: string): Promise<StudioPlanLimits | null> {
  const d = await adminGetDoc(`studioPlanLimits/${planId}`);
  if (!d) return null;
  const n = (k: string) => Number(d[k] ?? 0) || 0;
  return { planId, channels: n("channels"), cameras: n("cameras"), streamingHours: n("streamingHours"), storageMb: n("storageMb"), aiMinutes: n("aiMinutes"), updatedAt: String(d.updatedAt ?? "") };
}
export async function listLimits(): Promise<StudioPlanLimits[]> {
  const rows = await adminListDocs("studioPlanLimits");
  return rows.map((d) => ({ planId: String(d.planId ?? d.id), channels: Number(d.channels ?? 0), cameras: Number(d.cameras ?? 0), streamingHours: Number(d.streamingHours ?? 0), storageMb: Number(d.storageMb ?? 0), aiMinutes: Number(d.aiMinutes ?? 0), updatedAt: String(d.updatedAt ?? "") }));
}
export async function saveLimits(l: StudioPlanLimits) {
  await adminSetDoc(`studioPlanLimits/${l.planId}`, { ...l, updatedAt: new Date().toISOString() } as never, false);
}

export async function listAddons(): Promise<StudioAddon[]> {
  const rows = await adminListDocs("studioAddons");
  return rows
    .map((d) => ({
      id: String(d.id),
      name: String(d.name ?? ""),
      kind: (d.kind as StudioAddon["kind"]) ?? "storage",
      amount: Number(d.amount ?? 0),
      price: Number(d.price ?? 0),
      currency: String(d.currency ?? ""),
      billingPeriod: (d.billingPeriod as StudioAddon["billingPeriod"]) ?? "monthly",
      active: d.active === true,
      sortOrder: Number(d.sortOrder ?? 0),
      updatedAt: String(d.updatedAt ?? ""),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
export async function saveAddon(a: StudioAddon) {
  const id = a.id || crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const rec = { ...a, id, updatedAt: new Date().toISOString() };
  await adminSetDoc(`studioAddons/${id}`, rec as never, false);
  return rec;
}
export async function deleteAddon(id: string) {
  await adminDeleteDoc(`studioAddons/${id}`);
}

/* ------------------------------- watch page ------------------------------- */

export async function publicWatch(orgId: string) {
  const org = await adminGetDoc(`organizations/${orgId}`);
  if (!org) return null;
  const ws = await getWorkspace(orgId, String(org.name ?? ""));
  if (!ws.watchPageEnabled) return null;
  const { liveVideoIdForWatch, channelInfo } = await import("@/lib/youtube.server");
  const ch = await channelInfo(orgId);
  const videoId = ch.connected ? await liveVideoIdForWatch(orgId) : null;
  return { name: ws.name, logoUrl: ws.logoUrl, videoId, channelTitle: ch.title, channelId: ch.channelId, givingUrl: ws.givingUrl, prayerUrl: ws.prayerUrl };
}
