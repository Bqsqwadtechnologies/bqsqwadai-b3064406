/**
 * Organization AI — shared, client-safe data model.
 *
 * Organization AI is a first-class workspace for organizations, departments and
 * teams. It is deliberately separate from Business AI (which is a single
 * business account operating customer channels): an organization owns members,
 * departments, teams, workspaces, projects, tasks and layered knowledge, with
 * authorization enforced at every level by `organization.server.ts`.
 *
 * Nothing about pricing lives here. Organization plans are created and priced
 * at runtime by administrators and stored in Firestore
 * (`organizationPlans/{planId}`); there are intentionally no default plans and
 * no fallback prices anywhere in the client.
 */

/* -------------------------------------------------------------------------- */
/* Roles and permissions                                                       */
/* -------------------------------------------------------------------------- */

export const ORG_ROLES = [
  "owner",
  "org_admin",
  "department_admin",
  "manager",
  "member",
  "viewer",
] as const;

export type OrgRole = (typeof ORG_ROLES)[number];

export const ORG_ROLE_LABEL: Record<OrgRole, string> = {
  owner: "Owner",
  org_admin: "Organization Admin",
  department_admin: "Department Admin",
  manager: "Manager",
  member: "Member",
  viewer: "Viewer",
};

export const ORG_PERMISSIONS = [
  "org.read",
  "org.manage",
  "members.read",
  "members.manage",
  "departments.manage",
  "teams.manage",
  "workspaces.read",
  "workspaces.manage",
  "projects.read",
  "projects.manage",
  "tasks.manage",
  "knowledge.read",
  "knowledge.manage",
  "assistant.use",
  "automation.read",
  "automation.manage",
  "analytics.read",
  "memory.manage",
  "prompts.manage",
  "billing.read",
] as const;

export type OrgPermission = (typeof ORG_PERMISSIONS)[number];

const READ_ONLY: OrgPermission[] = [
  "org.read",
  "members.read",
  "workspaces.read",
  "projects.read",
  "knowledge.read",
  "automation.read",
];

export const ORG_ROLE_PERMISSIONS: Record<OrgRole, OrgPermission[]> = {
  owner: [...ORG_PERMISSIONS],
  org_admin: [
    "org.read",
    "org.manage",
    "members.read",
    "members.manage",
    "departments.manage",
    "teams.manage",
    "workspaces.read",
    "workspaces.manage",
    "projects.read",
    "projects.manage",
    "tasks.manage",
    "knowledge.read",
    "knowledge.manage",
    "assistant.use",
    "automation.read",
    "automation.manage",
    "analytics.read",
    "memory.manage",
    "prompts.manage",
    "billing.read",
  ],
  department_admin: [
    "org.read",
    "members.read",
    "teams.manage",
    "workspaces.read",
    "workspaces.manage",
    "projects.read",
    "projects.manage",
    "tasks.manage",
    "knowledge.read",
    "knowledge.manage",
    "assistant.use",
    "automation.read",
    "automation.manage",
    "analytics.read",
  ],
  manager: [
    "org.read",
    "members.read",
    "workspaces.read",
    "projects.read",
    "projects.manage",
    "tasks.manage",
    "knowledge.read",
    "knowledge.manage",
    "assistant.use",
    "automation.read",
    "analytics.read",
  ],
  member: [
    ...READ_ONLY,
    "tasks.manage",
    "assistant.use",
  ],
  viewer: [...READ_ONLY],
};

export function orgRoleHas(role: OrgRole, permission: OrgPermission): boolean {
  return ORG_ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/* -------------------------------------------------------------------------- */
/* Records                                                                     */
/* -------------------------------------------------------------------------- */

export type Organization = {
  id: string;
  name: string;
  slug: string;
  ownerUid: string;
  industry: string;
  about: string;
  planId: string | null;
  planStatus: "none" | "trialing" | "active" | "expired";
  planExpiresAt: string | null;
  smartHighlight: boolean;
  memoryEnabled: boolean;
  createdAt: string;
};

export type OrgMember = {
  id: string;
  orgId: string;
  uid: string | null;
  email: string;
  name: string;
  role: OrgRole;
  departmentId: string | null;
  teamId: string | null;
  status: "invited" | "active" | "suspended";
  createdAt: string;
};

export type OrgDepartment = {
  id: string;
  orgId: string;
  name: string;
  description: string;
  createdAt: string;
};

export type OrgTeam = {
  id: string;
  orgId: string;
  departmentId: string | null;
  name: string;
  description: string;
  createdAt: string;
};

/** Knowledge and chat live inside a workspace; access is scoped by level. */
export type OrgWorkspace = {
  id: string;
  orgId: string;
  departmentId: string | null;
  teamId: string | null;
  name: string;
  purpose: string;
  assistantInstructions: string;
  createdAt: string;
};

export type OrgProject = {
  id: string;
  orgId: string;
  workspaceId: string | null;
  name: string;
  summary: string;
  status: "planning" | "active" | "on_hold" | "done";
  dueAt: string | null;
  createdAt: string;
};

export type OrgTask = {
  id: string;
  orgId: string;
  projectId: string;
  title: string;
  detail: string;
  assigneeEmail: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  status: "todo" | "doing" | "blocked" | "done";
  dueAt: string | null;
  createdAt: string;
};

export type OrgKnowledgeScope = "organization" | "department" | "team" | "workspace";

export type OrgKnowledge = {
  id: string;
  orgId: string;
  scope: OrgKnowledgeScope;
  scopeId: string | null;
  title: string;
  sourceType: "text" | "file" | "url";
  sourceName: string;
  version: number;
  characters: number;
  createdAt: string;
  createdByEmail: string | null;
};

export type OrgActivity = {
  id: string;
  orgId: string;
  kind: string;
  detail: string;
  actorEmail: string | null;
  createdAt: string;
};

export type OrgUsage = {
  id: string;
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
  createdAt: string;
};

/* -------------------------------------------------------------------------- */
/* Runtime-configured plan (administrator owned, never hardcoded)              */
/* -------------------------------------------------------------------------- */

export type OrgPlan = {
  id: string;
  name: string;
  description: string;
  status: "draft" | "active" | "retired";
  billingPeriod: "monthly" | "quarterly" | "yearly";
  /** Reference price in USD. Charged amounts are computed server-side. */
  priceUsd: number;
  memberLimit: number;
  workspaceLimit: number;
  storageMb: number;
  creditAllowance: number;
  inputTokenAllowance: number;
  outputTokenAllowance: number;
  features: string[];
  models: string[];
  supportLevel: string;
  trialDays: number;
  autoRenew: boolean;
  recommended: boolean;
  /** New organizations start on this plan automatically. */
  isDefault: boolean;
  /** Admin kill switch: blocks new sign-ups and pauses the plan for existing orgs (data kept). */
  deactivated?: boolean;
  deactivationNotice?: string;
  sortOrder: number;
  updatedAt: string;
};

/** Feature IDs an administrator can grant to an organization plan. */
export const ORG_FEATURES = [
  "assistant",
  "knowledge",
  "smart_highlight",
  "projects",
  "automation",
  "analytics",
  "collaboration",
  "integrations",
  "memory",
  "prompts",
  "studio_live",
  "studio_youtube",
  "studio_lower_thirds",
  "studio_media",
  "studio_schedule",
  "studio_analytics",
  "studio_watch_page",
] as const;

export type OrgFeature = (typeof ORG_FEATURES)[number];

export const ORG_FEATURE_LABEL: Record<OrgFeature, string> = {
  assistant: "Organization AI assistant",
  knowledge: "Knowledge base & retrieval",
  smart_highlight: "Smart Highlight",
  projects: "Projects & tasks",
  automation: "Workflow automation",
  analytics: "Analytics",
  collaboration: "Team collaboration",
  integrations: "Integrations",
  memory: "Organization memory",
  prompts: "Prompt library",
  studio_live: "Studio: live production workspace",
  studio_youtube: "Studio: YouTube live streaming",
  studio_lower_thirds: "Studio: lower thirds, verses & saved content",
  studio_media: "Studio: media library",
  studio_schedule: "Studio: order of service & schedule",
  studio_analytics: "Studio: live analytics",
  studio_watch_page: "Studio: public watch page",
};
