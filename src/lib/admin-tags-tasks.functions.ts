import { createServerFn } from "@tanstack/react-start";
import { verifyIdToken } from "@/lib/firebase-admin.server";
import * as ops from "@/lib/admin-tags-tasks.server";
import type { SalesStatus, TaskStatus } from "@/lib/admin-tags-tasks.server";

async function auth(idToken: string) {
  if (!idToken) throw new Error("Please sign in again.");
  return verifyIdToken(idToken);
}

export const tagsList = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string }) => data).handler(async ({ data }) => {
  await auth(data.idToken);
  return ops.listTags();
});

export const tagsCreate = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  name: string;
  label?: string;
  description?: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.createTag(data);
});

export const tagsAssign = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  uid: string;
  tags: string[];
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.assignUserTags(data.uid, data.tags);
});

export const tasksListMine = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string }) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return ops.listTasksForUser(user.uid, user.isAdmin);
});

export const tasksCreate = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  type?: string;
  title: string;
  description?: string;
  assignees?: string[];
  dueAt?: string;
  relatedUid?: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.createTask(user, data);
});

export const tasksCreatePersonal = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  title: string;
  description?: string;
  type?: string;
  dueAt?: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return ops.createTask(user, {
    title: data.title,
    description: data.description,
    type: data.type || "personal",
    assignees: [user.uid],
    dueAt: data.dueAt,
  });
});


export const tasksUpdateStatus = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  taskId: string;
  status: TaskStatus;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return ops.updateTaskStatus(user, data.taskId, data.status);
});

export const salesSubmit = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  company: string;
  needs: string;
  expectedUsage: string;
  contact: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return ops.submitSalesRequest(user, data);
});

export const salesList = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string }) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.listSalesRequests();
});

export const salesTransition = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  salesId: string;
  next: SalesStatus;
  assigneeUid?: string;
  agreedPrice?: number;
  currency?: string;
  durationDays?: number;
  startsAt?: string;
  endsAt?: string;
  creditsGranted?: number;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return ops.transitionSales(user, data.salesId, data.next, {
    assigneeUid: data.assigneeUid,
    agreedPrice: data.agreedPrice,
    currency: data.currency,
    durationDays: data.durationDays,
    startsAt: data.startsAt,
    endsAt: data.endsAt,
    creditsGranted: data.creditsGranted,
  });
});

export const salesExpirePlans = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string }) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return { expired: await ops.expireCustomPlans() };
});
