/**
 * Organization AI API — the only way the browser touches organization data.
 *
 * Every handler verifies the Firebase ID token, resolves the caller's real
 * membership row and role from the database, and enforces the permission the
 * action requires. Nothing trusts a role, organization id or plan sent by the
 * client. Administrator-only handlers additionally require the platform
 * `system.manage` / `pricing.manage` permissions.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ORG_ROLES, type OrgRole } from "@/lib/organization-schema";

const token = z.string().min(20);
const id = z.string().min(1).max(64);
const text = (max = 2000) => z.string().trim().max(max);

async function caller(idToken: string) {
  const { verifyIdToken } = await import("@/lib/firebase-admin.server");
  return verifyIdToken(idToken);
}

async function engine() {
  return import("@/lib/organization.server");
}

/* -------------------------------------------------------------------------- */
/* Organizations                                                               */
/* -------------------------------------------------------------------------- */

export const listOrganizations = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    return { organizations: await org.listMyOrganizations(user) };
  });

export const createOrganization = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        name: z.string().trim().min(2).max(120),
        industry: text(80),
        about: text(1000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    return org.createOrganization(user, {
      name: data.name,
      industry: data.industry,
      about: data.about,
    });
  });

/** Everything the console needs for one organization, in one authorized read. */
export const getOrganizationWorkspace = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "org.read");
    const planState = await org.planStateFor(membership.org);

    const { adminQuery } = await import("@/lib/firebase-admin.server");
    const [memberRows, departmentRows, teamRows, workspaceRows, projectRows, taskRows, knowledgeRows, activity, projectChatRows] =
      await Promise.all([
        org.members.list(data.orgId),
        org.departments.list(data.orgId),
        org.teams.list(data.orgId),
        org.workspaces.list(data.orgId),
        org.projects.list(data.orgId),
        org.tasks.list(data.orgId),
        org.knowledge.list(data.orgId),
        org.listActivity(data.orgId),
        adminQuery({
          from: [{ collectionId: "organizationProjectChats" }],
          where: { fieldFilter: { field: { fieldPath: "orgId" }, op: "EQUAL", value: { stringValue: data.orgId } } },
          limit: 200,
        }).catch(() => []),
      ]);

    return {
      organization: membership.org,
      me: membership.member,
      plan: planState.plan,
      planActive: planState.active,
      planFeatures: planState.features,
      planReason: planState.reason,
      members: memberRows,
      departments: departmentRows,
      teams: teamRows,
      workspaces: workspaceRows,
      projects: projectRows,
      tasks: taskRows,
      knowledge: knowledgeRows,
      activity,
      projectChats: projectChatRows.map((row) => ({
        id: String(row.id || row.__id || ""),
        projectId: String(row.projectId || ""),
        chatId: String(row.chatId || ""),
        title: String(row.title || "Conversation"),
        attachedAt: String(row.createdAt || ""),
      })),
    };
  });

export const updateOrganizationSettings = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        name: z.string().trim().min(2).max(120).optional(),
        industry: text(80).optional(),
        about: text(1000).optional(),
        smartHighlight: z.boolean().optional(),
        memoryEnabled: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const { orgId, idToken: _t, ...patch } = data;
    void _t;
    const membership = await org.requireMembership(user, orgId, "org.manage");
    await org.updateOrganization(orgId, patch);
    await org.logActivity(orgId, "organization.updated", "Settings changed", membership.member.email);
    return { ok: true as const };
  });

/* -------------------------------------------------------------------------- */
/* Members, departments, teams                                                 */
/* -------------------------------------------------------------------------- */

export const inviteMember = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        email: z.string().email(),
        name: text(120),
        role: z.enum(ORG_ROLES),
        departmentId: id.optional(),
        teamId: id.optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "members.manage");
    const planState = await org.planStateFor(membership.org);
    const current = await org.members.list(data.orgId);
    if (planState.plan && planState.plan.memberLimit > 0 && current.length >= planState.plan.memberLimit) {
      throw new Error("This organization has reached the member limit of its plan.");
    }
    if (current.some((m) => m.email === data.email.toLowerCase())) {
      throw new Error("That person is already a member or invited.");
    }
    // Only an owner can mint another owner.
    if (data.role === "owner" && membership.role !== "owner") {
      throw new Error("Only the organization owner can grant owner access.");
    }
    const memberId = await org.members.invite(data.orgId, {
      email: data.email,
      name: data.name,
      role: data.role as OrgRole,
      ...(data.departmentId ? { departmentId: data.departmentId } : {}),
      ...(data.teamId ? { teamId: data.teamId } : {}),
    });
    await org.logActivity(data.orgId, "member.invited", data.email, membership.member.email);
    return { id: memberId };
  });

export const updateMember = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        memberId: id,
        role: z.enum(ORG_ROLES).optional(),
        status: z.enum(["invited", "active", "suspended"]).optional(),
        departmentId: z.string().max(64).optional(),
        teamId: z.string().max(64).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "members.manage");
    if (data.role === "owner" && membership.role !== "owner") {
      throw new Error("Only the organization owner can grant owner access.");
    }
    if (data.memberId === membership.member.id && data.role && data.role !== membership.role) {
      throw new Error("You cannot change your own role.");
    }
    const { idToken: _t, orgId, memberId, ...patch } = data;
    void _t;
    await org.members.update(orgId, memberId, patch as never);
    await org.logActivity(orgId, "member.updated", memberId, membership.member.email);
    return { ok: true as const };
  });

export const removeMember = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id, memberId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "members.manage");
    if (data.memberId === membership.member.id) throw new Error("You cannot remove yourself.");
    await org.members.remove(data.orgId, data.memberId);
    await org.logActivity(data.orgId, "member.removed", data.memberId, membership.member.email);
    return { ok: true as const };
  });

export const saveDepartment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        departmentId: id.optional(),
        name: z.string().trim().min(2).max(120),
        description: text(500),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "departments.manage");
    const payload = { name: data.name, description: data.description };
    const departmentId = data.departmentId
      ? (await org.departments.update(data.orgId, data.departmentId, payload), data.departmentId)
      : await org.departments.create(data.orgId, payload);
    await org.logActivity(data.orgId, "department.saved", data.name, membership.member.email);
    return { id: departmentId };
  });

export const removeDepartment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id, departmentId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    await org.requireMembership(user, data.orgId, "departments.manage");
    await org.departments.remove(data.orgId, data.departmentId);
    return { ok: true as const };
  });

export const saveTeam = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        name: z.string().trim().min(2).max(120),
        description: text(500),
        departmentId: z.string().max(64).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "teams.manage");
    const teamId = await org.teams.create(data.orgId, {
      name: data.name,
      description: data.description,
      ...(data.departmentId ? { departmentId: data.departmentId } : {}),
    });
    await org.logActivity(data.orgId, "team.created", data.name, membership.member.email);
    return { id: teamId };
  });

export const removeTeam = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id, teamId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    await org.requireMembership(user, data.orgId, "teams.manage");
    await org.teams.remove(data.orgId, data.teamId);
    return { ok: true as const };
  });

/* -------------------------------------------------------------------------- */
/* Workspaces, projects, tasks                                                 */
/* -------------------------------------------------------------------------- */

export const saveWorkspace = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        workspaceId: id.optional(),
        name: z.string().trim().min(2).max(120),
        purpose: text(500),
        assistantInstructions: text(2000).optional(),
        departmentId: z.string().max(64).optional(),
        teamId: z.string().max(64).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "workspaces.manage");
    const planState = await org.planStateFor(membership.org);
    const existing = await org.workspaces.list(data.orgId);
    if (
      !data.workspaceId &&
      planState.plan &&
      planState.plan.workspaceLimit > 0 &&
      existing.length >= planState.plan.workspaceLimit
    ) {
      throw new Error("This organization has reached the workspace limit of its plan.");
    }
    const payload = {
      name: data.name,
      purpose: data.purpose,
      assistantInstructions: data.assistantInstructions ?? "",
      ...(data.departmentId ? { departmentId: data.departmentId } : {}),
      ...(data.teamId ? { teamId: data.teamId } : {}),
    };
    const workspaceId = data.workspaceId
      ? (await org.workspaces.update(data.orgId, data.workspaceId, payload), data.workspaceId)
      : await org.workspaces.create(data.orgId, payload);
    await org.logActivity(data.orgId, "workspace.saved", data.name, membership.member.email);
    return { id: workspaceId };
  });

export const removeWorkspace = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id, workspaceId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    await org.requireMembership(user, data.orgId, "workspaces.manage");
    await org.workspaces.remove(data.orgId, data.workspaceId);
    return { ok: true as const };
  });

export const saveProject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        projectId: id.optional(),
        name: z.string().trim().min(2).max(160),
        summary: text(1000),
        workspaceId: z.string().max(64).optional(),
        status: z.enum(["planning", "active", "on_hold", "done"]).optional(),
        dueAt: z.string().max(40).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "projects.manage");
    await org.requireOrgFeature(membership.org, "projects");
    const projectId = data.projectId
      ? (await org.projects.update(data.orgId, data.projectId, {
          name: data.name,
          summary: data.summary,
          ...(data.status ? { status: data.status } : {}),
          ...(data.dueAt ? { dueAt: data.dueAt } : {}),
        }),
        data.projectId)
      : await org.projects.create(data.orgId, {
          name: data.name,
          summary: data.summary,
          ...(data.workspaceId ? { workspaceId: data.workspaceId } : {}),
          ...(data.dueAt ? { dueAt: data.dueAt } : {}),
        });
    await org.logActivity(data.orgId, "project.saved", data.name, membership.member.email);
    return { id: projectId };
  });

export const removeProject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id, projectId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    await org.requireMembership(user, data.orgId, "projects.manage");
    await org.projects.remove(data.orgId, data.projectId);
    return { ok: true as const };
  });

export const saveTask = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        taskId: id.optional(),
        projectId: id,
        title: z.string().trim().min(2).max(200),
        detail: text(2000).optional(),
        assigneeEmail: z.string().email().optional(),
        priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
        status: z.enum(["todo", "doing", "blocked", "done"]).optional(),
        dueAt: z.string().max(40).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "tasks.manage");
    await org.requireOrgFeature(membership.org, "projects");
    const taskId = data.taskId
      ? (await org.tasks.update(data.orgId, data.taskId, {
          title: data.title,
          ...(data.status ? { status: data.status } : {}),
          ...(data.priority ? { priority: data.priority } : {}),
          ...(data.assigneeEmail ? { assigneeEmail: data.assigneeEmail.toLowerCase() } : {}),
        }),
        data.taskId)
      : await org.tasks.create(data.orgId, {
          projectId: data.projectId,
          title: data.title,
          ...(data.detail ? { detail: data.detail } : {}),
          ...(data.assigneeEmail ? { assigneeEmail: data.assigneeEmail } : {}),
          ...(data.priority ? { priority: data.priority } : {}),
          ...(data.dueAt ? { dueAt: data.dueAt } : {}),
        });
    return { id: taskId };
  });

export const removeTask = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id, taskId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    await org.requireMembership(user, data.orgId, "tasks.manage");
    await org.tasks.remove(data.orgId, data.taskId);
    return { ok: true as const };
  });

/* -------------------------------------------------------------------------- */
/* Knowledge                                                                   */
/* -------------------------------------------------------------------------- */

export const addOrganizationKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        title: z.string().trim().min(2).max(200),
        body: z.string().min(1).max(400_000),
        scope: z.enum(["organization", "department", "team", "workspace"]),
        scopeId: z.string().max(64).optional(),
        sourceType: z.enum(["text", "file", "url"]).optional(),
        sourceName: z.string().max(300).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "knowledge.manage");
    await org.requireOrgFeature(membership.org, "knowledge");
    if (data.scope !== "organization" && !data.scopeId) {
      throw new Error("Choose which department, team or workspace this knowledge belongs to.");
    }
    const knowledgeId = await org.knowledge.add(data.orgId, membership.member.email, {
      title: data.title,
      body: data.body,
      scope: data.scope,
      ...(data.scopeId ? { scopeId: data.scopeId } : {}),
      ...(data.sourceType ? { sourceType: data.sourceType } : {}),
      ...(data.sourceName ? { sourceName: data.sourceName } : {}),
    });
    return { id: knowledgeId };
  });

export const replaceOrganizationKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: token, orgId: id, knowledgeId: id, body: z.string().min(1).max(400_000) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "knowledge.manage");
    await org.knowledge.replace(data.orgId, data.knowledgeId, membership.member.email, data.body);
    return { ok: true as const };
  });

export const removeOrganizationKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id, knowledgeId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    await org.requireMembership(user, data.orgId, "knowledge.manage");
    await org.knowledge.remove(data.orgId, data.knowledgeId);
    return { ok: true as const };
  });

/* -------------------------------------------------------------------------- */
/* Assistant and analytics                                                     */
/* -------------------------------------------------------------------------- */

export const askOrganizationAssistant = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        workspaceId: z.string().max(64).optional(),
        question: z.string().trim().min(1).max(8000),
        history: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) }))
          .max(24)
          .optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "assistant.use");
    const { answerForOrganization } = await import("@/lib/organization-assistant.server");
    return answerForOrganization({
      membership,
      workspaceId: data.workspaceId ?? null,
      question: data.question,
      ...(data.history ? { history: data.history } : {}),
    });
  });

export const getOrganizationAnalytics = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, orgId: id }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "analytics.read");
    await org.requireOrgFeature(membership.org, "analytics");
    return org.usageAnalytics(data.orgId);
  });

/* -------------------------------------------------------------------------- */
/* Plans: public read, administrator write                                     */
/* -------------------------------------------------------------------------- */

export const listOrganizationPlans = createServerFn({ method: "GET" }).handler(async () => {
  const org = await import("@/lib/organization.server");
  return { plans: await org.listPlans(false) };
});

async function requireAdmin(idToken: string, permission: "system.manage" | "pricing.manage") {
  const access = await import("@/lib/admin-access.server");
  const guard = await import("@/lib/learning-guard.server");
  return access.requirePermission(idToken, permission, await guard.callerIp());
}

export const adminListOrganizationPlans = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const org = await import("@/lib/organization.server");
    return { plans: await org.listPlans(true) };
  });

export const adminSaveOrganizationPlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        plan: z.object({
          id: z.string().max(64),
          name: z.string().trim().min(2).max(120),
          description: text(1000),
          status: z.enum(["draft", "active", "retired"]),
          billingPeriod: z.enum(["monthly", "quarterly", "yearly"]),
          priceUsd: z.number().min(0).max(1_000_000),
          memberLimit: z.number().int().min(0).max(1_000_000),
          workspaceLimit: z.number().int().min(0).max(100_000),
          storageMb: z.number().int().min(0).max(10_000_000),
          creditAllowance: z.number().min(0).max(100_000_000),
          inputTokenAllowance: z.number().min(0).max(1_000_000_000_000),
          outputTokenAllowance: z.number().min(0).max(1_000_000_000_000),
          features: z.array(z.string().max(64)).max(64),
          models: z.array(z.string().max(120)).max(64),
          supportLevel: text(120),
          trialDays: z.number().int().min(0).max(365),
          autoRenew: z.boolean(),
          recommended: z.boolean(),
          isDefault: z.boolean().default(false),
          sortOrder: z.number().int().min(0).max(999),
        }),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const identity = await requireAdmin(data.idToken, "pricing.manage");
    const org = await import("@/lib/organization.server");
    const audit = await import("@/lib/audit.server");
    const saved = await org.savePlan({ ...data.plan, updatedAt: new Date().toISOString() });
    await audit.logAudit({
      actorUid: identity.uid,
      actorEmail: identity.email ?? null,
      action: "organization.plan.saved",
      target: saved.id,
      metadata: { name: saved.name, status: saved.status, priceUsd: saved.priceUsd },
    });
    return saved;
  });

export const adminDeleteOrganizationPlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, planId: id }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const org = await import("@/lib/organization.server");
    await org.deletePlan(data.planId);
    return { ok: true as const };
  });

/** Administrator assigns / activates an organization's plan. */
export const adminSetOrganizationPlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        orgId: id,
        planId: id,
        status: z.enum(["none", "trialing", "active", "expired"]),
        expiresAt: z.string().max(40).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const org = await import("@/lib/organization.server");
    await org.setOrganizationPlan(data.orgId, data.planId, data.status, data.expiresAt ?? null);
    return { ok: true as const };
  });

/* -------------------------------------------------------------------------- */
/* Token & generation cost rules (administrator)                               */
/* -------------------------------------------------------------------------- */

export const adminListPricingRules = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const pricing = await import("@/lib/token-pricing.server");
    return {
      tokenRules: await pricing.listTokenRules(),
      generationRules: await pricing.listGenerationRules(),
      usagePolicy: await (await import("@/lib/usage-billing.server")).getUsageBillingPolicy(),
    };
  });

export const adminSaveTokenRule = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        rule: z.object({
          id: z.string().max(64),
          model: z.string().trim().min(1).max(160),
          provider: z.string().trim().min(1).max(80),
          customerClass: z.enum(["all", "free", "paid"]).default("all"),
          inputCreditsPerToken: z.number().finite().min(0).max(100).optional(),
          cachedInputCreditsPerToken: z.number().finite().min(0).max(100).optional(),
          outputCreditsPerToken: z.number().finite().min(0).max(100).optional(),
          inputCreditsPer1k: z.number().finite().min(0).max(100_000).optional(),
          cachedInputCreditsPer1k: z.number().finite().min(0).max(100_000).optional(),
          outputCreditsPer1k: z.number().finite().min(0).max(100_000).optional(),
          inputUsdPerMillion: z.number().finite().min(0).optional(),
          outputUsdPerMillion: z.number().finite().min(0).optional(),
          cachedInputUsdPerMillion: z.number().finite().min(0).optional(),
          inputImageUsdPerMillion: z.number().finite().min(0).optional(),
          outputImageUsdPerMillion: z.number().finite().min(0).optional(),
          minimumCredits: z.number().min(0).max(100_000),
          status: z.enum(["active", "inactive"]),
          effectiveFrom: z.string().max(40),
          plans: z.array(z.string().max(64)).max(64),
          features: z.array(z.string().max(80)).max(64),
          version: z.number().int().min(1).max(100_000),
        }).refine((rule) =>
          [
            rule.inputCreditsPerToken ?? (typeof rule.inputCreditsPer1k === "number" ? rule.inputCreditsPer1k / 1000 : undefined),
            rule.cachedInputCreditsPerToken ?? (typeof rule.cachedInputCreditsPer1k === "number" ? rule.cachedInputCreditsPer1k / 1000 : undefined),
            rule.outputCreditsPerToken ?? (typeof rule.outputCreditsPer1k === "number" ? rule.outputCreditsPer1k / 1000 : undefined),
          ].every((rate) => typeof rate === "number" && Number.isFinite(rate) && rate >= 0),
        "All three per-token customer credit rates are required."),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const pricing = await import("@/lib/token-pricing.server");
    const rule = data.rule;
    return pricing.saveTokenRule({
      ...rule,
      inputCreditsPerToken: rule.inputCreditsPerToken ?? Number(rule.inputCreditsPer1k) / 1000,
      cachedInputCreditsPerToken: rule.cachedInputCreditsPerToken ?? Number(rule.cachedInputCreditsPer1k) / 1000,
      outputCreditsPerToken: rule.outputCreditsPerToken ?? Number(rule.outputCreditsPer1k) / 1000,
      inputCreditsPer1k: rule.inputCreditsPer1k ?? Number(rule.inputCreditsPerToken) * 1000,
      cachedInputCreditsPer1k: rule.cachedInputCreditsPer1k ?? Number(rule.cachedInputCreditsPerToken) * 1000,
      outputCreditsPer1k: rule.outputCreditsPer1k ?? Number(rule.outputCreditsPerToken) * 1000,
      updatedAt: new Date().toISOString(),
    });
  });

export const adminDeleteTokenRule = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, ruleId: id }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const pricing = await import("@/lib/token-pricing.server");
    await pricing.deleteTokenRule(data.ruleId);
    return { ok: true as const };
  });

export const adminSaveUsageBillingPolicy = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: token,
    policy: z.object({ markupPercent: z.number().finite().min(0).max(10000), feePercent: z.number().finite().min(0).max(10000), usdPerCredit: z.number().finite().positive() }),
  }).parse(data))
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken, "pricing.manage");
    const billing = await import("@/lib/usage-billing.server");
    const before = await billing.getUsageBillingPolicy();
    const saved = await billing.saveUsageBillingPolicy(data.policy);
    const { logAudit } = await import("@/lib/audit.server");
    await logAudit({ actorUid: actor.uid, actorEmail: actor.email ?? null, action: "billing.policy_update", target: "config/usageBilling", metadata: { before, after: saved } });
    return saved;
  });

export const adminSaveGenerationRule = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        rule: z.object({
          id: z.string().max(64),
          operation: z.string().trim().min(2).max(80),
          label: z.string().trim().min(2).max(160),
          credits: z.number().min(0).max(1_000_000),
          creditsPerUnit: z.number().min(0).max(1_000_000),
          unit: z.enum(["none", "second", "minute", "page", "image"]),
          status: z.enum(["active", "inactive"]),
          version: z.number().int().min(1).max(100_000),
        }),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const pricing = await import("@/lib/token-pricing.server");
    return pricing.saveGenerationRule({ ...data.rule, updatedAt: new Date().toISOString() });
  });

export const adminDeleteGenerationRule = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token, ruleId: id }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken, "pricing.manage");
    const pricing = await import("@/lib/token-pricing.server");
    await pricing.deleteGenerationRule(data.ruleId);
    return { ok: true as const };
  });


/** Attach an owned shared conversation to an organization project by reference. */
export const attachChatToProject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    idToken: token,
    orgId: id,
    projectId: id,
    chatId: z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/),
  }).parse(data))
  .handler(async ({ data }) => {
    const user = await caller(data.idToken);
    const org = await engine();
    const membership = await org.requireMembership(user, data.orgId, "projects.manage");
    const projects = await org.projects.list(data.orgId);
    const project = projects.find((item) => item.id === data.projectId);
    if (!project) throw new Error("Project not found.");
    const { readChat } = await import("@/lib/chat.server");
    const chat = await readChat(user.uid, data.chatId);
    if (!chat) throw new Error("Conversation not found or not owned by this account.");
    const { adminSetDoc } = await import("@/lib/firebase-admin.server");
    const linkId = [data.orgId, data.projectId, data.chatId].join("__");
    const now = new Date().toISOString();
    await adminSetDoc("organizationProjectChats/" + linkId, {
      orgId: data.orgId,
      projectId: data.projectId,
      chatId: data.chatId,
      title: chat.title,
      ownerUid: user.uid,
      attachedByUid: user.uid,
      attachedByEmail: membership.member.email || "",
      createdAt: now,
      updatedAt: now,
    });
    await org.logActivity(data.orgId, "project.chat_attached", project.name + ": " + chat.title, membership.member.email);
    return { ok: true as const, projectName: project.name, title: chat.title };
  });
