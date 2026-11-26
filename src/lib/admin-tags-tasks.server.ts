/**
 * Admin tags, member tasks, and Contact Sales pipeline.
 * Tags unlock dashboards; tasks drive work; Contact Sales creates custom plans.
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminListDocs,
  adminQuery,
  adminSetDoc,
  type VerifiedUser,
} from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";
import { notifyTaskComplete } from "@/lib/notifications.server";

type Row = Record<string, unknown>;
const str = (v: unknown, f = "") => (v === undefined || v === null ? f : String(v));
const num = (v: unknown, f = 0) => (Number.isFinite(Number(v)) ? Number(v) : f);
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)) : []);
const now = () => new Date().toISOString();

export class AdminOpsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminOpsError";
  }
}

/* -------------------------------------------------------------------------- */
/* Tags                                                                        */
/* -------------------------------------------------------------------------- */

export type AdminTag = {
  id: string;
  name: string;
  label: string;
  description: string;
  createdAt: string;
};

export async function listTags(): Promise<AdminTag[]> {
  const rows = await adminListDocs("adminTags");
  return rows
    .map((r) => ({
      id: str(r.id),
      name: str(r.name),
      label: str(r.label, str(r.name)),
      description: str(r.description),
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createTag(input: {
  name: string;
  label?: string;
  description?: string;
}): Promise<AdminTag> {
  const name = input.name
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 40);
  if (name.length < 2) throw new AdminOpsError("Tag name is too short.");
  const existing = await adminGetDoc(`adminTags/${name}`);
  if (existing) throw new AdminOpsError("That tag already exists.");
  const record = {
    name,
    label: (input.label ?? name).slice(0, 60),
    description: (input.description ?? "").slice(0, 240),
    createdAt: now(),
  };
  await adminSetDoc(`adminTags/${name}`, record as never, false);
  return { id: name, ...record };
}

/** Assign tags to a user profile (users/{uid}.adminTags). */
export async function assignUserTags(uid: string, tags: string[]): Promise<string[]> {
  const clean = tags
    .map((t) => t.toLowerCase().replace(/[^a-z0-9_-]/g, ""))
    .filter(Boolean)
    .slice(0, 20);
  await adminSetDoc(`users/${uid}`, { adminTags: clean, tagsUpdatedAt: now() } as never);
  return clean;
}

export async function getUserTags(uid: string): Promise<string[]> {
  const doc = await adminGetDoc(`users/${uid}`);
  return list(doc?.adminTags);
}

export async function userHasTag(uid: string, tag: string): Promise<boolean> {
  const tags = await getUserTags(uid);
  return tags.includes(tag.toLowerCase());
}

/* -------------------------------------------------------------------------- */
/* Tasks                                                                       */
/* -------------------------------------------------------------------------- */

export type TaskStatus = "open" | "in_progress" | "blocked" | "done";
export type TaskType = "general" | "contact_sales" | string;

const TASK_STATUSES = new Set<TaskStatus>(["open", "in_progress", "blocked", "done"]);
export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && TASK_STATUSES.has(value as TaskStatus);
}

export type AdminTask = {
  id: string;
  type: TaskType;
  title: string;
  description: string;
  assignees: string[];
  status: TaskStatus;
  dueAt: string | null;
  relatedUid: string | null;
  relatedTeamId: string | null;
  salesRequestId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

function toTask(row: Row, id: string): AdminTask {
  return {
    id,
    type: str(row.type, "general"),
    title: str(row.title),
    description: str(row.description),
    assignees: list(row.assignees),
    status: (str(row.status, "open") as TaskStatus) || "open",
    dueAt: row.dueAt ? str(row.dueAt) : null,
    relatedUid: row.relatedUid ? str(row.relatedUid) : null,
    relatedTeamId: row.relatedTeamId ? str(row.relatedTeamId) : null,
    salesRequestId: row.salesRequestId ? str(row.salesRequestId) : null,
    createdBy: str(row.createdBy),
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

export async function createTask(
  actor: VerifiedUser,
  input: {
    type?: TaskType;
    title: string;
    description?: string;
    assignees?: string[];
    dueAt?: string;
    relatedUid?: string;
    relatedTeamId?: string;
    salesRequestId?: string;
  },
): Promise<AdminTask> {
  const id = newId();
  const ts = now();
  const assignees = (input.assignees ?? []).slice(0, 20);
  const record = {
    type: input.type ?? "general",
    title: input.title.slice(0, 160),
    description: (input.description ?? "").slice(0, 4000),
    assignees,
    status: "open",
    dueAt: input.dueAt ?? "",
    relatedUid: input.relatedUid ?? "",
    relatedTeamId: input.relatedTeamId ?? "",
    salesRequestId: input.salesRequestId ?? "",
    createdBy: actor.uid,
    createdAt: ts,
    updatedAt: ts,
  };
  await adminSetDoc(`adminTasks/${id}`, record as never, false);

  for (const uid of assignees) {
    void notifyTaskComplete({
      uid,
      kind: "system",
      title: "New task assigned",
      body: input.title.slice(0, 120),
      link: "/dashboard",
    }).catch(() => undefined);
  }
  return toTask(record, id);
}

export async function updateTaskStatus(
  actor: VerifiedUser,
  taskId: string,
  status: TaskStatus,
): Promise<AdminTask> {
  if (!isTaskStatus(status)) throw new AdminOpsError("Choose a valid task status.");
  if (!taskId || taskId.length > 160) throw new AdminOpsError("Invalid task reference.");
  const doc = await adminGetDoc(`adminTasks/${taskId}`);
  if (!doc) throw new AdminOpsError("Task not found.");
  const assignees = list(doc.assignees);
  const createdBy = str(doc.createdBy);
  if (!actor.isAdmin && !assignees.includes(actor.uid) && createdBy !== actor.uid) {
    throw new AdminOpsError("You are not assigned to this task.");
  }
  const ts = now();
  await adminSetDoc(`adminTasks/${taskId}`, { status, updatedAt: ts } as never);
  for (const uid of assignees) {
    void notifyTaskComplete({
      uid,
      kind: "system",
      title: "Task updated",
      body: `${str(doc.title)} → ${status}`,
      link: "/dashboard",
    }).catch(() => undefined);
  }
  return toTask({ ...doc, status, updatedAt: ts }, taskId);
}

export async function listTasksForUser(uid: string, isAdmin: boolean): Promise<AdminTask[]> {
  const rows = await adminListDocs("adminTasks");
  return rows
    .map((r) => toTask(r, str(r.id)))
    .filter((t) => isAdmin || t.assignees.includes(uid) || t.createdBy === uid)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 100);
}

/* -------------------------------------------------------------------------- */
/* Contact Sales                                                               */
/* -------------------------------------------------------------------------- */

export type SalesStatus =
  | "submitted"
  | "assigned"
  | "negotiating"
  | "agreed"
  | "active"
  | "expired"
  | "cancelled";

export type SalesRequest = {
  id: string;
  uid: string;
  company: string;
  needs: string;
  expectedUsage: string;
  contact: string;
  status: SalesStatus;
  assigneeUid: string | null;
  agreedPrice: number | null;
  currency: string | null;
  durationDays: number | null;
  startsAt: string | null;
  endsAt: string | null;
  creditsGranted: number | null;
  customPlanId: string | null;
  taskId: string | null;
  createdAt: string;
  updatedAt: string;
};

function toSales(row: Row, id: string): SalesRequest {
  return {
    id,
    uid: str(row.uid),
    company: str(row.company),
    needs: str(row.needs),
    expectedUsage: str(row.expectedUsage),
    contact: str(row.contact),
    status: (str(row.status, "submitted") as SalesStatus) || "submitted",
    assigneeUid: row.assigneeUid ? str(row.assigneeUid) : null,
    agreedPrice: row.agreedPrice !== undefined && row.agreedPrice !== "" ? num(row.agreedPrice) : null,
    currency: row.currency ? str(row.currency) : null,
    durationDays: row.durationDays !== undefined && row.durationDays !== "" ? num(row.durationDays) : null,
    startsAt: row.startsAt ? str(row.startsAt) : null,
    endsAt: row.endsAt ? str(row.endsAt) : null,
    creditsGranted:
      row.creditsGranted !== undefined && row.creditsGranted !== "" ? num(row.creditsGranted) : null,
    customPlanId: row.customPlanId ? str(row.customPlanId) : null,
    taskId: row.taskId ? str(row.taskId) : null,
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

const SALES_TRANSITIONS: Record<SalesStatus, SalesStatus[]> = {
  submitted: ["assigned", "cancelled"],
  assigned: ["negotiating", "cancelled"],
  negotiating: ["agreed", "cancelled"],
  agreed: ["active", "cancelled"],
  active: ["expired", "cancelled"],
  expired: [],
  cancelled: [],
};

export async function submitSalesRequest(
  user: VerifiedUser,
  input: { company: string; needs: string; expectedUsage: string; contact: string },
): Promise<SalesRequest> {
  const id = newId();
  const ts = now();
  const record = {
    uid: user.uid,
    company: input.company.slice(0, 120),
    needs: input.needs.slice(0, 2000),
    expectedUsage: input.expectedUsage.slice(0, 500),
    contact: input.contact.slice(0, 200),
    status: "submitted",
    assigneeUid: "",
    agreedPrice: "",
    currency: "",
    durationDays: "",
    startsAt: "",
    endsAt: "",
    creditsGranted: "",
    customPlanId: "",
    taskId: "",
    createdAt: ts,
    updatedAt: ts,
  };
  await adminSetDoc(`salesRequests/${id}`, record as never, false);

  // Auto-create admin task of type contact_sales.
  const task = await createTask(user, {
    type: "contact_sales",
    title: `Contact Sales: ${input.company.slice(0, 80)}`,
    description: input.needs.slice(0, 1000),
    relatedUid: user.uid,
    salesRequestId: id,
  });
  await adminSetDoc(`salesRequests/${id}`, { taskId: task.id, updatedAt: now() } as never);

  void notifyTaskComplete({
    uid: user.uid,
    kind: "system",
    title: "Contact Sales received",
    body: "Our team will review your request shortly.",
    link: "/contact",
  }).catch(() => undefined);

  return toSales({ ...record, taskId: task.id }, id);
}

export async function transitionSales(
  actor: VerifiedUser,
  salesId: string,
  next: SalesStatus,
  patch: Partial<{
    assigneeUid: string;
    agreedPrice: number;
    currency: string;
    durationDays: number;
    startsAt: string;
    endsAt: string;
    creditsGranted: number;
  }> = {},
): Promise<SalesRequest> {
  if (!actor.isAdmin) throw new AdminOpsError("Admin only.");
  const doc = await adminGetDoc(`salesRequests/${salesId}`);
  if (!doc) throw new AdminOpsError("Sales request not found.");
  const current = (str(doc.status, "submitted") as SalesStatus) || "submitted";
  if (!SALES_TRANSITIONS[current].includes(next)) {
    throw new AdminOpsError(`Cannot move from ${current} to ${next}.`);
  }
  const ts = now();
  const update: Row = { status: next, updatedAt: ts };
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined && v !== null) update[k] = v;
  }
  await adminSetDoc(`salesRequests/${salesId}`, update as never);

  const uid = str(doc.uid);
  // Cancellation must revoke the canonical app entitlement as well as the
  // Contact Sales ledger record. Expiry is handled by expireCustomPlans below.
  if (next === "cancelled" && doc.customPlanId) {
    const { revokeEntitlement } = await import("@/lib/entitlements.server");
    await revokeEntitlement(uid, str(doc.customPlanId));
    await adminSetDoc(`customPlans/${str(doc.customPlanId)}`, {
      status: "cancelled",
      updatedAt: ts,
    } as never);
  }
  void notifyTaskComplete({
    uid,
    kind: "system",
    title: `Sales update: ${next}`,
    body: str(doc.company),
    link: "/contact",
  }).catch(() => undefined);

  // When moving to active, create custom plan.
  if (next === "active") {
    const startsAt = str(patch.startsAt || doc.startsAt || ts);
    const durationDays = num(patch.durationDays ?? doc.durationDays, 30);
    const endsAt =
      patch.endsAt ||
      str(doc.endsAt) ||
      new Date(new Date(startsAt).getTime() + durationDays * 86_400_000).toISOString();
    const planId = newId();
    await adminSetDoc(
      `customPlans/${planId}`,
      {
        ownerUid: uid,
        salesRequestId: salesId,
        startsAt,
        endsAt,
        creditsGranted: num(patch.creditsGranted ?? doc.creditsGranted),
        entitlements: ["custom_sales_plan"],
        status: "active",
        createdAt: ts,
        updatedAt: ts,
      } as never,
      false,
    );
    // Contact Sales is a first-class entitlement source, not just a private
    // customPlans ledger row. This is the same canonical record read by the app.
    const { grantEntitlement } = await import("@/lib/entitlements.server");
    await grantEntitlement(uid, {
      planId,
      module: "business",
      state: "active",
      source: "contact_sales",
      startsAt,
      expiresAt: endsAt,
      includedFeatures: ["custom_sales_plan"],
    });
    await adminSetDoc(`salesRequests/${salesId}`, {
      customPlanId: planId,
      startsAt,
      endsAt,
      updatedAt: ts,
    } as never);
    void notifyTaskComplete({
      uid,
      kind: "system",
      title: "Custom plan activated",
      body: `Your plan is active until ${endsAt.slice(0, 10)}.`,
      link: "/credits",
    }).catch(() => undefined);
  }

  const refreshed = await adminGetDoc(`salesRequests/${salesId}`);
  return toSales(refreshed ?? { ...doc, ...update }, salesId);
}

/** Enforce custom plan expiry (call from scheduled job or entitlement checks). */
export async function expireCustomPlans(nowIso = now()): Promise<number> {
  const rows = await adminListDocs("customPlans");
  let n = 0;
  for (const row of rows) {
    if (str(row.status) !== "active") continue;
    const endsAt = str(row.endsAt);
    if (!endsAt || endsAt > nowIso) continue;
    await adminSetDoc(`customPlans/${str(row.id)}`, {
      status: "expired",
      updatedAt: nowIso,
    } as never);
    if (row.ownerUid) {
      const { revokeEntitlement } = await import("@/lib/entitlements.server");
      await revokeEntitlement(str(row.ownerUid), str(row.id));
      void notifyTaskComplete({
        uid: str(row.ownerUid),
        kind: "system",
        title: "Custom plan expired",
        body: "Your custom plan has ended. Contact sales to renew.",
        link: "/contact",
      }).catch(() => undefined);
    }
    n += 1;
  }
  return n;
}

export async function listSalesRequests(): Promise<SalesRequest[]> {
  const rows = await adminListDocs("salesRequests");
  return rows
    .map((r) => toSales(r, str(r.id)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function isCustomPlanActive(uid: string, at = now()): Promise<boolean> {
  const rows = await adminQuery({
    from: [{ collectionId: "customPlans" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "ownerUid" },
        op: "EQUAL",
        value: { stringValue: uid },
      },
    },
    limit: 50,
  } as never);
  return rows.some((r) => {
    if (str(r.status) !== "active") return false;
    const starts = str(r.startsAt);
    const ends = str(r.endsAt);
    if (starts && starts > at) return false;
    if (ends && ends <= at) return false;
    return true;
  });
}
