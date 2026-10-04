import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const token = z.string().min(10);
const section = z.enum(["main", "business", "learning", "companion", "organization"]);

async function admin(idToken: string) {
  const access = await import("@/lib/admin-access.server");
  const guard = await import("@/lib/learning-guard.server");
  return access.requirePermission(idToken, "pricing.manage", await guard.callerIp());
}

async function requireTestMode(uid: string) {
  const s = await import("@/lib/admin-plan-switch.server");
  if (!(await s.planTestOn(uid))) throw new Error("Turn on Plan Test Mode first to switch plans for free.");
  return s;
}

export const adminPlanTestState = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, targetUid: z.string().max(128).optional() }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const s = await import("@/lib/admin-plan-switch.server");
    const target = data.targetUid?.trim() || who.uid;
    const u = await (await import("@/lib/firebase-admin.server")).adminGetDoc(`users/${target}`);
    return {
      testMode: await s.planTestOn(who.uid),
      self: who.uid,
      target: { uid: target, email: String(u?.email ?? who.email ?? ""), name: String(u?.fullName ?? "") },
      sections: await s.sectionStates(target),
    };
  });

export const adminSetPlanTestMode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, on: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const s = await import("@/lib/admin-plan-switch.server");
    await s.setPlanTest(who.uid, data.on);
    const a = await import("@/lib/audit.server");
    await a.logAudit({ actorUid: who.uid, actorEmail: who.email ?? null, action: data.on ? "admin.plan_test.enabled" : "admin.plan_test.disabled", target: who.uid });
    return { ok: true as const };
  });

export const adminFindAccounts = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, query: z.string().trim().min(2).max(120) }).parse(d))
  .handler(async ({ data }) => {
    await admin(data.idToken);
    const { findUsers } = await import("@/lib/credits.server");
    return (await findUsers(data.query, 10)).map((u) => ({ uid: u.uid, email: u.email, name: u.fullName }));
  });

export const adminSwitchPlan = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: token, targetUid: z.string().min(1).max(128), section, planId: z.string().min(1).max(120),
    days: z.number().int().min(1).max(3650), orgId: z.string().max(128).optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const s = await requireTestMode(who.uid);
    await s.switchPlan({ ...data, actorUid: who.uid });
    return { ok: true as const };
  });

export const adminDeactivateUserPlan = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, targetUid: z.string().min(1).max(128), section, orgId: z.string().max(128).optional() }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const s = await requireTestMode(who.uid);
    await s.deactivatePlan({ ...data, actorUid: who.uid });
    return { ok: true as const };
  });
