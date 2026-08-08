/**
 * Business Center server functions.
 *
 * Thin wrappers only (server-fn splitting requirement): every handler verifies
 * the Firebase ID token, re-checks the live Business subscription, enforces the
 * tier's capability list server-side and only then calls into
 * `business-center.server.ts`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requiredStepName } from "@/lib/entitlements";

const token = z.string().min(20);
const tokenInput = z.object({ idToken: token });

async function ctx(idToken: string, route: string) {
  const admin = await import("./firebase-admin.server");
  const business = await import("./business.server");
  const workspace = await import("./business-workspace.server");
  const center = await import("./business-center.server");
  const gate = await import("./entitlements.server");
  let ip: string | null = null;
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    ip = getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    ip = null;
  }
  const user = await admin.verifyIdToken(idToken);
  const access = await business.requireBusinessAccess(user, route, ip);
  const entitlements = await gate.resolveEntitlements(user);
  const needFeature = (feature: Parameters<typeof gate.requireEntitlement>[1]) =>
    gate.requireEntitlement(user, feature, route, ip, entitlements);
  return { user, access, business, workspace, center, gate, entitlements, needFeature, ip };
}

const VAULT_LIMITS: Record<string, number> = {
  business_starter: 100,
  business_basic: 250,
  business_standard: 400,
  business_professional: 500,
  business_premium: 2000,
  business_super_premium: 10_000,
  business_enterprise: 50_000,
};
const WORKSPACE_LIMITS: Record<string, number> = {
  business_starter: 1,
  business_basic: 2,
  business_standard: 2,
  business_professional: 3,
  business_premium: 10,
  business_super_premium: 30,
  business_enterprise: 100,
};

export const getBusinessCenter = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput.extend({ workspaceId: z.string().max(80).optional() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, center, entitlements, needFeature } = await ctx(data.idToken, "/business/center");
    await needFeature("business.knowledge_vault");
    const workspaces = await center.ensureWorkspace(
      user.uid,
      user.email ? `${user.email.split("@")[0]}'s business` : "My business",
    );
    const activeId =
      data.workspaceId && workspaces.some((w) => w.id === data.workspaceId)
        ? data.workspaceId
        : workspaces[0].id;
    const [vault, faqs, plans, reports] = await Promise.all([
      center.listVault(user.uid, activeId),
      center.listFaqs(user.uid, activeId),
      center.listPlans(user.uid, activeId),
      center.listReports(user.uid, activeId),
    ]);
    const tierId = access.tierId ?? "";
    const can = (f: Parameters<typeof needFeature>[0]) => entitlements.features.includes(f);
    return {
      activeId,
      workspaces,
      vault,
      faqs,
      plans,
      reports,
      categories: [...center.VAULT_CATEGORIES],
      planSections: [...center.PLAN_SECTIONS],
      agents: center.AGENTS.map((a) => ({ id: a.id, name: a.name, blurb: a.blurb })),
      limits: {
        workspaces: WORKSPACE_LIMITS[tierId] ?? 1,
        vault: VAULT_LIMITS[tierId] ?? 100,
      },
      tiers: {
        business: entitlements.business,
        step: tierId,
      },
      can: {
        vault: can("business.knowledge_vault"),
        multiWorkspace: can("business.workspaces_multi"),
        faq: can("business.faq"),
        faqAi: can("business.faq_ai"),
        businessPlan: can("business.plan_basic"),
        planAdvanced: can("business.plan_advanced"),
        intelligence: can("business.intelligence"),
        agents: can("business.agents"),
        orchestration: can("business.multi_agent"),
      },
      requiredPlan: {
        vault: requiredStepName("business.knowledge_vault"),
        faq: requiredStepName("business.faq"),
        businessPlan: requiredStepName("business.plan_basic"),
        intelligence: requiredStepName("business.intelligence"),
        agents: requiredStepName("business.agents"),
        orchestration: requiredStepName("business.multi_agent"),
      },
    };
  });

export const saveBusinessWorkspace = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({
        id: z.string().max(80).optional(),
        name: z.string().max(120).optional(),
        industry: z.string().max(80).optional(),
        description: z.string().max(6000).optional(),
        goals: z.string().max(4000).optional(),
        brandVoice: z.string().max(2000).optional(),
        instructions: z.string().max(4000).optional(),
        website: z.string().max(300).optional(),
        location: z.string().max(300).optional(),
        hours: z.string().max(300).optional(),
        contact: z.string().max(300).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/workspace");
    await needFeature("business.workspace");
    const { idToken: _t, ...rest } = data;
    const limit = user.isAdmin ? 999 : (WORKSPACE_LIMITS[access.tierId ?? ""] ?? 1);
    return center.saveWorkspace(user.uid, rest, limit);
  });

export const deleteBusinessWorkspace = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.extend({ id: z.string().min(1).max(80) }).parse(data))
  .handler(async ({ data }) => {
    const { user, center , needFeature } = await ctx(data.idToken, "/business/center/workspace-delete");
    await center.deleteWorkspace(user.uid, data.id);
    return { ok: true } as const;
  });

export const saveVaultEntry = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({
        id: z.string().max(80).optional(),
        workspaceId: z.string().min(1).max(80),
        title: z.string().max(160).optional(),
        category: z.string().max(80).optional(),
        description: z.string().max(500).optional(),
        content: z.string().max(40_000).optional(),
        tags: z.array(z.string().max(40)).max(15).optional(),
        source: z.string().max(120).optional(),
        archived: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/vault");
    await needFeature("business.knowledge_vault");
    const { idToken: _t, ...rest } = data;
    const limit = user.isAdmin ? 100_000 : (VAULT_LIMITS[access.tierId ?? ""] ?? 100);
    return center.saveVaultEntry(user.uid, rest, limit);
  });

export const deleteVaultEntry = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.extend({ id: z.string().min(1).max(80) }).parse(data))
  .handler(async ({ data }) => {
    const { user, center , needFeature } = await ctx(data.idToken, "/business/center/vault-delete");
    await center.deleteVaultEntry(user.uid, data.id);
    return { ok: true } as const;
  });

export const duplicateVaultEntry = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.extend({ id: z.string().min(1).max(80) }).parse(data))
  .handler(async ({ data }) => {
    const { user, center , needFeature } = await ctx(data.idToken, "/business/center/vault-copy");
    return center.duplicateVaultEntry(user.uid, data.id);
  });

export const saveBusinessFaq = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({
        id: z.string().max(80).optional(),
        workspaceId: z.string().min(1).max(80),
        question: z.string().max(400).optional(),
        answer: z.string().max(6000).optional(),
        category: z.string().max(80).optional(),
        tags: z.array(z.string().max(40)).max(12).optional(),
        enabled: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/faq");
    await needFeature("business.faq");
    const { idToken: _t, ...rest } = data;
    return center.saveFaq(user.uid, rest);
  });

export const deleteBusinessFaq = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.extend({ id: z.string().min(1).max(80) }).parse(data))
  .handler(async ({ data }) => {
    const { user, center , needFeature } = await ctx(data.idToken, "/business/center/faq-delete");
    await center.deleteFaq(user.uid, data.id);
    return { ok: true } as const;
  });

export const importBusinessFaqs = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({
        workspaceId: z.string().min(1).max(80),
        items: z
          .array(
            z.object({
              question: z.string().max(400),
              answer: z.string().max(6000),
              category: z.string().max(80).optional(),
            }),
          )
          .max(200),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/faq-import");
    await needFeature("business.faq_ai");
    const saved = await center.importBusinessFaqsCompat(user.uid, data.workspaceId, data.items);
    return { saved };
  });

export const generatePlanSection = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({ workspaceId: z.string().min(1).max(80), section: z.string().min(2).max(160) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/plan");
    await needFeature("business.plan_basic");
    const list = await center.listWorkspaces(user.uid);
    const ws = list.find((w) => w.id === data.workspaceId);
    if (!ws) throw new Error("That business workspace no longer exists.");
    return { body: await center.generatePlanSection(user.uid, ws, data.section) };
  });

export const saveBusinessPlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({
        id: z.string().max(80).optional(),
        workspaceId: z.string().min(1).max(80),
        title: z.string().max(160),
        sections: z
          .array(z.object({ title: z.string().max(160), body: z.string().max(20_000) }))
          .max(40),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/plan-save");
    await needFeature("business.plan_basic");
    const { idToken: _t, ...rest } = data;
    return center.savePlan(user.uid, rest);
  });

export const deleteBusinessPlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.extend({ id: z.string().min(1).max(80) }).parse(data))
  .handler(async ({ data }) => {
    const { user, center , needFeature } = await ctx(data.idToken, "/business/center/plan-delete");
    await center.deletePlan(user.uid, data.id);
    return { ok: true } as const;
  });

export const runBusinessIntelligence = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput.extend({ workspaceId: z.string().min(1).max(80) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/intelligence");
    await needFeature("business.intelligence");
    const list = await center.listWorkspaces(user.uid);
    const ws = list.find((w) => w.id === data.workspaceId);
    if (!ws) throw new Error("That business workspace no longer exists.");
    return center.runIntelligence(user.uid, ws);
  });

export const runBusinessAgent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({
        workspaceId: z.string().min(1).max(80),
        agent: z.enum([
          "marketing",
          "sales",
          "support",
          "research",
          "operations",
          "strategy",
          "finance",
          "executive",
        ]),
        task: z.string().min(3).max(2000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/agent");
    const feature = data.agent === "executive" ? "business.multi_agent" : "business.agents";
    await needFeature(feature);
    const list = await center.listWorkspaces(user.uid);
    const ws = list.find((w) => w.id === data.workspaceId);
    if (!ws) throw new Error("That business workspace no longer exists.");
    return center.runAgent(user.uid, ws, data.agent, data.task);
  });

export const askBusinessAi = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    tokenInput
      .extend({ workspaceId: z.string().min(1).max(80), question: z.string().min(2).max(2000) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, center , needFeature } = await ctx(data.idToken, "/business/center/ask");
    await needFeature("business.chat");
    const list = await center.listWorkspaces(user.uid);
    const ws = list.find((w) => w.id === data.workspaceId);
    if (!ws) throw new Error("That business workspace no longer exists.");
    return center.answerBusinessQuestion(user.uid, ws, data.question);
  });

export const deleteBusinessReport = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.extend({ id: z.string().min(1).max(80) }).parse(data))
  .handler(async ({ data }) => {
    const { user, center , needFeature } = await ctx(data.idToken, "/business/center/report-delete");
    await center.deleteReport(user.uid, data.id);
    return { ok: true } as const;
  });
