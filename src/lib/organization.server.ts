/**
 * Organization AI engine — server only.
 *
 * Firestore collections (all rows carry `orgId`, every query filters on it):
 *  - organizations/{id}
 *  - organizationMembers/{id}
 *  - organizationDepartments/{id}
 *  - organizationTeams/{id}
 *  - organizationWorkspaces/{id}
 *  - organizationProjects/{id}
 *  - organizationTasks/{id}
 *  - organizationKnowledge/{id}       body encrypted at rest
 *  - organizationActivity/{id}
 *  - organizationUsage/{id}
 *  - organizationPlans/{planId}       administrator-configured, never hardcoded
 *
 * Authorization: `requireMembership` resolves the caller's membership row and
 * role for an organization and throws when a required permission is missing.
 * No caller-supplied role is ever trusted.
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminListDocs,
  adminQuery,
  adminSetDoc,
  type VerifiedUser,
} from "@/lib/firebase-admin.server";
import { decryptText, encryptText, newId } from "@/lib/business.server";
import {
  orgRoleHas,
  type OrgKnowledge,
  type OrgKnowledgeScope,
  type OrgMember,
  type OrgPermission,
  type OrgPlan,
  type OrgRole,
  type Organization,
} from "@/lib/organization-schema";

type Row = Record<string, unknown>;

const str = (v: unknown, fallback = "") => (v === undefined || v === null ? fallback : String(v));
const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const bool = (v: unknown, fallback = false) => (typeof v === "boolean" ? v : fallback);
const now = () => new Date().toISOString();

export class OrgAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrgAccessError";
  }
}

/** Every list query filters on orgId server-side, then re-filters defensively. */
async function scoped(collectionId: string, orgId: string, limit = 500, extra?: Row): Promise<Row[]> {
  const filters: Row[] = [
    { fieldFilter: { field: { fieldPath: "orgId" }, op: "EQUAL", value: { stringValue: orgId } } },
  ];
  for (const [field, value] of Object.entries(extra ?? {})) {
    filters.push({
      fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: String(value) } },
    });
  }
  const rows = await adminQuery({
    from: [{ collectionId }],
    where: filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } },
    limit,
  } as never);
  return rows.filter((r) => str(r.orgId) === orgId);
}

/* -------------------------------------------------------------------------- */
/* Organizations and membership                                                */
/* -------------------------------------------------------------------------- */

function toOrganization(row: Row): Organization {
  return {
    id: str(row.id),
    name: str(row.name),
    slug: str(row.slug),
    ownerUid: str(row.ownerUid),
    industry: str(row.industry),
    about: str(row.about),
    planId: row.planId ? str(row.planId) : null,
    planStatus: (str(row.planStatus, "none") as Organization["planStatus"]) ?? "none",
    planExpiresAt: row.planExpiresAt ? str(row.planExpiresAt) : null,
    smartHighlight: bool(row.smartHighlight, true),
    memoryEnabled: bool(row.memoryEnabled, true),
    createdAt: str(row.createdAt),
  };
}

function toMember(row: Row): OrgMember {
  return {
    id: str(row.id),
    orgId: str(row.orgId),
    uid: row.uid ? str(row.uid) : null,
    email: str(row.email).toLowerCase(),
    name: str(row.name),
    role: (str(row.role, "member") as OrgRole) ?? "member",
    departmentId: row.departmentId ? str(row.departmentId) : null,
    teamId: row.teamId ? str(row.teamId) : null,
    status: (str(row.status, "active") as OrgMember["status"]) ?? "active",
    createdAt: str(row.createdAt),
  };
}

/** Organizations the caller belongs to (owner rows included). */
export async function listMyOrganizations(user: VerifiedUser): Promise<Organization[]> {
  const byUid = await adminQuery({
    from: [{ collectionId: "organizationMembers" }],
    where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: user.uid } } },
    limit: 200,
  } as never);
  const byEmail = user.email
    ? await adminQuery({
        from: [{ collectionId: "organizationMembers" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "email" },
            op: "EQUAL",
            value: { stringValue: user.email.toLowerCase() },
          },
        },
        limit: 200,
      } as never)
    : [];

  const orgIds = new Set<string>();
  for (const row of [...byUid, ...byEmail]) {
    if (str(row.status, "active") !== "suspended") orgIds.add(str(row.orgId));
  }
  const orgs: Organization[] = [];
  for (const id of orgIds) {
    const doc = await adminGetDoc(`organizations/${id}`);
    if (doc) orgs.push(toOrganization({ ...doc, id }));
  }
  return orgs.sort((a, b) => a.name.localeCompare(b.name));
}

export type Membership = { org: Organization; member: OrgMember; role: OrgRole };

/**
 * Resolves the caller's membership for an organization and enforces a
 * permission. Invited rows are claimed (uid stamped) on first authenticated use
 * so an invitation becomes a real membership without a second system.
 */
export async function requireMembership(
  user: VerifiedUser,
  orgId: string,
  permission: OrgPermission,
): Promise<Membership> {
  const doc = await adminGetDoc(`organizations/${orgId}`);
  if (!doc) throw new OrgAccessError("That organization does not exist.");
  const org = toOrganization({ ...doc, id: orgId });

  const rows = await scoped("organizationMembers", orgId, 500);
  const email = (user.email ?? "").toLowerCase();
  let row = rows.find((r) => str(r.uid) === user.uid);
  if (!row && email) row = rows.find((r) => str(r.email).toLowerCase() === email);

  if (!row && org.ownerUid === user.uid) {
    // Self-heal: the owner always has a membership row.
    const id = newId();
    const seed = {
      orgId,
      uid: user.uid,
      email,
      name: user.name ?? email,
      role: "owner",
      departmentId: "",
      teamId: "",
      status: "active",
      createdAt: now(),
    };
    await adminSetDoc(`organizationMembers/${id}`, seed as never);
    row = { ...seed, id };
  }

  if (!row) throw new OrgAccessError("You are not a member of this organization.");
  const member = toMember(row);
  if (member.status === "suspended") {
    throw new OrgAccessError("Your access to this organization has been suspended.");
  }
  if (!member.uid) {
    await adminSetDoc(`organizationMembers/${member.id}`, {
      uid: user.uid,
      status: "active",
    } as never);
    member.uid = user.uid;
    member.status = "active";
  }
  if (!orgRoleHas(member.role, permission)) {
    throw new OrgAccessError("Your role in this organization does not allow that action.");
  }
  return { org, member, role: member.role };
}

export async function createOrganization(
  user: VerifiedUser,
  input: { name: string; industry: string; about: string },
): Promise<Organization> {
  const id = newId();
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const record = {
    name: input.name,
    slug,
    ownerUid: user.uid,
    industry: input.industry,
    about: input.about,
    planId: "",
    planStatus: "none",
    planExpiresAt: "",
    smartHighlight: true,
    memoryEnabled: true,
    createdAt: now(),
  };
  await adminSetDoc(`organizations/${id}`, record as never);
  await adminSetDoc(`organizationMembers/${newId()}`, {
    orgId: id,
    uid: user.uid,
    email: (user.email ?? "").toLowerCase(),
    name: user.name ?? user.email ?? "Owner",
    role: "owner",
    departmentId: "",
    teamId: "",
    status: "active",
    createdAt: now(),
  } as never);
  await logActivity(id, "organization.created", `${input.name} created`, user.email);
  return toOrganization({ ...record, id });
}

export async function updateOrganization(
  orgId: string,
  patch: Partial<Pick<Organization, "name" | "industry" | "about" | "smartHighlight" | "memoryEnabled">>,
): Promise<void> {
  const data: Row = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) data[key] = value;
  }
  if (Object.keys(data).length === 0) return;
  await adminSetDoc(`organizations/${orgId}`, data as never);
}

/* -------------------------------------------------------------------------- */
/* Generic collection helpers                                                  */
/* -------------------------------------------------------------------------- */

async function insert(collectionId: string, orgId: string, data: Row): Promise<string> {
  const id = newId();
  await adminSetDoc(`${collectionId}/${id}`, { ...data, orgId, createdAt: now() } as never);
  return id;
}

async function patch(collectionId: string, orgId: string, id: string, data: Row): Promise<void> {
  const existing = await adminGetDoc(`${collectionId}/${id}`);
  if (!existing || str(existing.orgId) !== orgId) throw new OrgAccessError("Record not found.");
  await adminSetDoc(`${collectionId}/${id}`, data as never);
}

async function remove(collectionId: string, orgId: string, id: string): Promise<void> {
  const existing = await adminGetDoc(`${collectionId}/${id}`);
  if (!existing || str(existing.orgId) !== orgId) throw new OrgAccessError("Record not found.");
  await adminDeleteDoc(`${collectionId}/${id}`);
}

export const members = {
  list: async (orgId: string) => (await scoped("organizationMembers", orgId)).map(toMember),
  invite: (orgId: string, data: { email: string; name: string; role: OrgRole; departmentId?: string; teamId?: string }) =>
    insert("organizationMembers", orgId, {
      email: data.email.toLowerCase(),
      name: data.name,
      role: data.role,
      departmentId: data.departmentId ?? "",
      teamId: data.teamId ?? "",
      uid: "",
      status: "invited",
    }),
  update: (orgId: string, id: string, data: { role?: OrgRole; status?: OrgMember["status"]; departmentId?: string; teamId?: string }) =>
    patch("organizationMembers", orgId, id, data as Row),
  remove: (orgId: string, id: string) => remove("organizationMembers", orgId, id),
};

export const departments = {
  list: async (orgId: string) =>
    (await scoped("organizationDepartments", orgId)).map((r) => ({
      id: str(r.id),
      orgId,
      name: str(r.name),
      description: str(r.description),
      createdAt: str(r.createdAt),
    })),
  create: (orgId: string, data: { name: string; description: string }) =>
    insert("organizationDepartments", orgId, { ...data }),
  update: (orgId: string, id: string, data: { name?: string; description?: string }) =>
    patch("organizationDepartments", orgId, id, data as Row),
  remove: (orgId: string, id: string) => remove("organizationDepartments", orgId, id),
};

export const teams = {
  list: async (orgId: string) =>
    (await scoped("organizationTeams", orgId)).map((r) => ({
      id: str(r.id),
      orgId,
      departmentId: r.departmentId ? str(r.departmentId) : null,
      name: str(r.name),
      description: str(r.description),
      createdAt: str(r.createdAt),
    })),
  create: (orgId: string, data: { name: string; description: string; departmentId?: string }) =>
    insert("organizationTeams", orgId, { ...data, departmentId: data.departmentId ?? "" }),
  remove: (orgId: string, id: string) => remove("organizationTeams", orgId, id),
};

export const workspaces = {
  list: async (orgId: string) =>
    (await scoped("organizationWorkspaces", orgId)).map((r) => ({
      id: str(r.id),
      orgId,
      departmentId: r.departmentId ? str(r.departmentId) : null,
      teamId: r.teamId ? str(r.teamId) : null,
      name: str(r.name),
      purpose: str(r.purpose),
      assistantInstructions: str(r.assistantInstructions),
      createdAt: str(r.createdAt),
    })),
  create: (
    orgId: string,
    data: { name: string; purpose: string; departmentId?: string; teamId?: string; assistantInstructions?: string },
  ) =>
    insert("organizationWorkspaces", orgId, {
      name: data.name,
      purpose: data.purpose,
      departmentId: data.departmentId ?? "",
      teamId: data.teamId ?? "",
      assistantInstructions: data.assistantInstructions ?? "",
    }),
  update: (orgId: string, id: string, data: { name?: string; purpose?: string; assistantInstructions?: string }) =>
    patch("organizationWorkspaces", orgId, id, data as Row),
  remove: (orgId: string, id: string) => remove("organizationWorkspaces", orgId, id),
};

export const projects = {
  list: async (orgId: string) =>
    (await scoped("organizationProjects", orgId)).map((r) => ({
      id: str(r.id),
      orgId,
      workspaceId: r.workspaceId ? str(r.workspaceId) : null,
      name: str(r.name),
      summary: str(r.summary),
      status: (str(r.status, "planning") as "planning" | "active" | "on_hold" | "done") ?? "planning",
      dueAt: r.dueAt ? str(r.dueAt) : null,
      createdAt: str(r.createdAt),
    })),
  create: (orgId: string, data: { name: string; summary: string; workspaceId?: string; dueAt?: string }) =>
    insert("organizationProjects", orgId, {
      name: data.name,
      summary: data.summary,
      workspaceId: data.workspaceId ?? "",
      dueAt: data.dueAt ?? "",
      status: "planning",
    }),
  update: (orgId: string, id: string, data: { status?: string; summary?: string; dueAt?: string; name?: string }) =>
    patch("organizationProjects", orgId, id, data as Row),
  remove: (orgId: string, id: string) => remove("organizationProjects", orgId, id),
};

export const tasks = {
  list: async (orgId: string) =>
    (await scoped("organizationTasks", orgId)).map((r) => ({
      id: str(r.id),
      orgId,
      projectId: str(r.projectId),
      title: str(r.title),
      detail: str(r.detail),
      assigneeEmail: r.assigneeEmail ? str(r.assigneeEmail) : null,
      priority: (str(r.priority, "normal") as "low" | "normal" | "high" | "urgent") ?? "normal",
      status: (str(r.status, "todo") as "todo" | "doing" | "blocked" | "done") ?? "todo",
      dueAt: r.dueAt ? str(r.dueAt) : null,
      createdAt: str(r.createdAt),
    })),
  create: (
    orgId: string,
    data: { projectId: string; title: string; detail?: string; assigneeEmail?: string; priority?: string; dueAt?: string },
  ) =>
    insert("organizationTasks", orgId, {
      projectId: data.projectId,
      title: data.title,
      detail: data.detail ?? "",
      assigneeEmail: (data.assigneeEmail ?? "").toLowerCase(),
      priority: data.priority ?? "normal",
      status: "todo",
      dueAt: data.dueAt ?? "",
    }),
  update: (orgId: string, id: string, data: { status?: string; priority?: string; assigneeEmail?: string; title?: string }) =>
    patch("organizationTasks", orgId, id, data as Row),
  remove: (orgId: string, id: string) => remove("organizationTasks", orgId, id),
};

/* -------------------------------------------------------------------------- */
/* Knowledge — encrypted at rest, retrieved only within authorized scope        */
/* -------------------------------------------------------------------------- */

function toKnowledge(row: Row): OrgKnowledge {
  return {
    id: str(row.id),
    orgId: str(row.orgId),
    scope: (str(row.scope, "organization") as OrgKnowledgeScope) ?? "organization",
    scopeId: row.scopeId ? str(row.scopeId) : null,
    title: str(row.title),
    sourceType: (str(row.sourceType, "text") as OrgKnowledge["sourceType"]) ?? "text",
    sourceName: str(row.sourceName),
    version: num(row.version, 1),
    characters: num(row.characters),
    createdAt: str(row.createdAt),
    createdByEmail: row.createdByEmail ? str(row.createdByEmail) : null,
  };
}

export const knowledge = {
  list: async (orgId: string) => (await scoped("organizationKnowledge", orgId)).map(toKnowledge),

  async add(
    orgId: string,
    actorEmail: string | null,
    data: { title: string; body: string; scope: OrgKnowledgeScope; scopeId?: string; sourceType?: OrgKnowledge["sourceType"]; sourceName?: string },
  ) {
    const id = await insert("organizationKnowledge", orgId, {
      title: data.title,
      scope: data.scope,
      scopeId: data.scopeId ?? "",
      sourceType: data.sourceType ?? "text",
      sourceName: data.sourceName ?? data.title,
      version: 1,
      characters: data.body.length,
      createdByEmail: actorEmail ?? "",
      body: await encryptText(data.body),
    });
    await logActivity(orgId, "knowledge.added", data.title, actorEmail);
    return id;
  },

  async replace(orgId: string, id: string, actorEmail: string | null, body: string) {
    const existing = await adminGetDoc(`organizationKnowledge/${id}`);
    if (!existing || str(existing.orgId) !== orgId) throw new OrgAccessError("Record not found.");
    await adminSetDoc(`organizationKnowledge/${id}`, {
      body: await encryptText(body),
      characters: body.length,
      version: num(existing.version, 1) + 1,
    } as never);
    await logActivity(orgId, "knowledge.updated", str(existing.title), actorEmail);
  },

  remove: (orgId: string, id: string) => remove("organizationKnowledge", orgId, id),

  /**
   * Retrieval for the assistant. Returns only entries the member's scope allows:
   * organization-wide entries, plus their department, team and the workspace
   * being used. Nothing outside those levels is ever read.
   */
  async retrieve(orgId: string, member: OrgMember, workspaceId: string | null, query: string, limit = 6) {
    const rows = (await scoped("organizationKnowledge", orgId)).filter((row) => {
      const scope = str(row.scope, "organization");
      const scopeId = str(row.scopeId);
      if (scope === "organization") return true;
      if (scope === "department") return !!member.departmentId && scopeId === member.departmentId;
      if (scope === "team") return !!member.teamId && scopeId === member.teamId;
      if (scope === "workspace") return !!workspaceId && scopeId === workspaceId;
      return false;
    });

    const terms = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 3);

    const scored = await Promise.all(
      rows.map(async (row) => {
        const body = await decryptText(str(row.body));
        const haystack = `${str(row.title)}\n${body}`.toLowerCase();
        const score = terms.reduce((total, term) => (haystack.includes(term) ? total + 1 : total), 0);
        return { meta: toKnowledge(row), body, score };
      }),
    );

    return scored
      .filter((entry) => entry.score > 0 || terms.length === 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  },
};

/* -------------------------------------------------------------------------- */
/* Activity, usage and analytics                                               */
/* -------------------------------------------------------------------------- */

export async function logActivity(
  orgId: string,
  kind: string,
  detail: string,
  actorEmail: string | null,
): Promise<void> {
  try {
    await adminSetDoc(`organizationActivity/${newId()}`, {
      orgId,
      kind,
      detail: detail.slice(0, 500),
      actorEmail: actorEmail ?? "",
      createdAt: now(),
    } as never);
  } catch {
    /* activity logging must never break the operation it describes */
  }
}

export async function listActivity(orgId: string, limit = 60) {
  const rows = await scoped("organizationActivity", orgId, 300);
  return rows
    .map((r) => ({
      id: str(r.id),
      orgId,
      kind: str(r.kind),
      detail: str(r.detail),
      actorEmail: r.actorEmail ? str(r.actorEmail) : null,
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** Records real backend-measured usage. The client never decides the charge. */
export async function recordUsage(entry: {
  orgId: string;
  uid: string;
  feature: string;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  creditsCharged: number;
  ruleVersion: string;
  operationId: string;
}): Promise<void> {
  await adminSetDoc(`organizationUsage/${newId()}`, { ...entry, createdAt: now() } as never);
}

export async function usageAnalytics(orgId: string) {
  const rows = await scoped("organizationUsage", orgId, 1000);
  const byFeature = new Map<string, { calls: number; credits: number; input: number; output: number }>();
  const byMember = new Map<string, { calls: number; credits: number }>();
  let credits = 0;
  let input = 0;
  let output = 0;

  for (const row of rows) {
    const feature = str(row.feature, "unknown");
    const uid = str(row.uid);
    const c = num(row.creditsCharged);
    const i = num(row.inputTokens);
    const o = num(row.outputTokens);
    credits += c;
    input += i;
    output += o;
    const f = byFeature.get(feature) ?? { calls: 0, credits: 0, input: 0, output: 0 };
    byFeature.set(feature, { calls: f.calls + 1, credits: f.credits + c, input: f.input + i, output: f.output + o });
    const m = byMember.get(uid) ?? { calls: 0, credits: 0 };
    byMember.set(uid, { calls: m.calls + 1, credits: m.credits + c });
  }

  return {
    operations: rows.length,
    creditsCharged: Number(credits.toFixed(4)),
    inputTokens: input,
    outputTokens: output,
    byFeature: [...byFeature.entries()].map(([feature, v]) => ({ feature, ...v })),
    byMember: [...byMember.entries()].map(([uid, v]) => ({ uid, ...v })),
  };
}

/* -------------------------------------------------------------------------- */
/* Plans — administrator configured at runtime                                 */
/* -------------------------------------------------------------------------- */

function toPlan(row: Row): OrgPlan {
  return {
    id: str(row.id),
    name: str(row.name),
    description: str(row.description),
    status: (str(row.status, "draft") as OrgPlan["status"]) ?? "draft",
    billingPeriod: (str(row.billingPeriod, "monthly") as OrgPlan["billingPeriod"]) ?? "monthly",
    priceUsd: num(row.priceUsd),
    memberLimit: num(row.memberLimit),
    workspaceLimit: num(row.workspaceLimit),
    storageMb: num(row.storageMb),
    creditAllowance: num(row.creditAllowance),
    inputTokenAllowance: num(row.inputTokenAllowance),
    outputTokenAllowance: num(row.outputTokenAllowance),
    features: Array.isArray(row.features) ? row.features.map((f) => String(f)) : [],
    models: Array.isArray(row.models) ? row.models.map((m) => String(m)) : [],
    supportLevel: str(row.supportLevel),
    trialDays: num(row.trialDays),
    autoRenew: bool(row.autoRenew, true),
    recommended: bool(row.recommended),
    isDefault: bool(row.isDefault),
    deactivated: bool(row.deactivated),
    deactivationNotice: str(row.deactivationNotice),
    sortOrder: num(row.sortOrder),
    updatedAt: str(row.updatedAt),
  };
}

export async function listPlans(includeDrafts = false): Promise<OrgPlan[]> {
  const rows = await adminListDocs("organizationPlans");
  return rows
    .map(toPlan)
    .filter((plan) => includeDrafts || (plan.status === "active" && !plan.deactivated))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.priceUsd - b.priceUsd);
}

export async function savePlan(plan: OrgPlan): Promise<OrgPlan> {
  const id = plan.id || newId();
  const record = { ...plan, id, updatedAt: now() };
  await adminSetDoc(`organizationPlans/${id}`, record as never);
  return record;
}

export async function deletePlan(id: string): Promise<void> {
  await adminDeleteDoc(`organizationPlans/${id}`);
}

/** The admin-selected default plan (first active plan flagged as default). */
export async function defaultPlan(): Promise<OrgPlan | null> {
  const plans = await listPlans(false).catch(() => [] as OrgPlan[]);
  return plans.find((p) => p.isDefault) ?? null;
}

/** Gives an organization with no plan the admin's default plan. */
async function assignDefaultPlan(
  orgId: string,
): Promise<Pick<Organization, "planId" | "planStatus" | "planExpiresAt"> | null> {
  const plan = await defaultPlan();
  if (!plan) return null;
  const trial = plan.trialDays > 0;
  const planExpiresAt = trial
    ? new Date(Date.now() + plan.trialDays * 86_400_000).toISOString()
    : "";
  const patch = {
    planId: plan.id,
    planStatus: (trial ? "trialing" : "active") as Organization["planStatus"],
    planExpiresAt,
  };
  await adminSetDoc(`organizations/${orgId}`, patch as never);
  return patch;
}

/** Resolves a plan and whether it is currently effective for an organization. */
export async function planStateFor(org: Organization): Promise<{
  plan: OrgPlan | null;
  active: boolean;
  features: string[];
  reason: string | null;
}> {
  if (!org.planId) {
    const assigned = await assignDefaultPlan(org.id);
    if (!assigned) {
      return {
        plan: null,
        active: false,
        features: [],
        reason: "No organization plan is available yet. An administrator needs to publish a default plan.",
      };
    }
    org = { ...org, ...assigned };
  }
  const row = await adminGetDoc(`organizationPlans/${org.planId}`);
  if (!row) {
    return { plan: null, active: false, features: [], reason: "The configured plan no longer exists." };
  }
  const plan = toPlan({ ...row, id: org.planId });
  if (plan.deactivated) {
    return {
      plan,
      active: false,
      features: [],
      reason:
        plan.deactivationNotice ||
        `The "${plan.name}" plan has been deactivated by BQ Sqwad AI. Your data is safe and nothing has been deleted. Please contact support or choose another plan.`,
    };
  }
  const expired =
    org.planStatus === "expired" ||
    (!!org.planExpiresAt && new Date(org.planExpiresAt).getTime() < Date.now());
  if (expired) {
    return { plan, active: false, features: [], reason: "The organization plan has expired." };
  }
  if (org.planStatus !== "active" && org.planStatus !== "trialing") {
    return { plan, active: false, features: [], reason: "The organization plan is not active." };
  }
  return { plan, active: true, features: plan.features, reason: null };
}

/** Feature gate: a plan must be active and grant the feature. */
export async function requireOrgFeature(org: Organization, feature: string): Promise<OrgPlan> {
  const state = await planStateFor(org);
  if (!state.active || !state.plan) {
    throw new OrgAccessError(state.reason ?? "An active organization plan is required.");
  }
  if (!state.features.includes(feature)) {
    throw new OrgAccessError("The organization's plan does not include that capability.");
  }
  return state.plan;
}

export async function setPlanDeactivated(planId: string, deactivated: boolean, notice: string): Promise<void> {
  const row = await adminGetDoc(`organizationPlans/${planId}`);
  if (!row) throw new Error("Plan not found.");
  await adminSetDoc(`organizationPlans/${planId}`, { deactivated, deactivationNotice: notice, updatedAt: now() } as never);
}

export async function setOrganizationPlan(
  orgId: string,
  planId: string,
  status: Organization["planStatus"],
  expiresAt: string | null,
): Promise<void> {
  const row = await adminGetDoc(`organizationPlans/${planId}`);
  if (row && row.deactivated === true && status !== "expired") {
    throw new Error("That plan is deactivated and can't take new organizations.");
  }
  await adminSetDoc(`organizations/${orgId}`, {
    planId,
    planStatus: status,
    planExpiresAt: expiresAt ?? "",
  } as never);
}
