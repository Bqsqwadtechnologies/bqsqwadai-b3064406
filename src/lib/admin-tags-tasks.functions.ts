import { createServerFn } from "@tanstack/react-start";
import { verifyIdToken } from "@/lib/firebase-admin.server";
import * as ops from "@/lib/admin-tags-tasks.server";
import type { SalesStatus, TaskStatus } from "@/lib/admin-tags-tasks.server";

async function auth(idToken: string) {
  if (!idToken) throw new Error("Please sign in again.");
  return verifyIdToken(idToken);
}

export const tagsList = createServerFn("POST", async (data: { idToken: string }) => {
  await auth(data.idToken);
  return ops.listTags();
});

export const tagsCreate = createServerFn("POST", async (data: {
  idToken: string;
  name: string;
  label?: string;
  description?: string;
}) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.createTag(data);
});

export const tagsAssign = createServerFn("POST", async (data: {
  idToken: string;
  uid: string;
  tags: string[];
}) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.assignUserTags(data.uid, data.tags);
});

export const tasksListMine = createServerFn("POST", async (data: { idToken: string }) => {
  const user = await auth(data.idToken);
  return ops.listTasksForUser(user.uid, user.isAdmin);
});

export const tasksCreate = createServerFn("POST", async (data: {
  idToken: string;
  type?: string;
  title: string;
  description?: string;
  assignees?: string[];
  dueAt?: string;
  relatedUid?: string;
}) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.createTask(user, data);
});

export const tasksUpdateStatus = createServerFn("POST", async (data: {
  idToken: string;
  taskId: string;
  status: TaskStatus;
}) => {
  const user = await auth(data.idToken);
  return ops.updateTaskStatus(user, data.taskId, data.status);
});

export const salesSubmit = createServerFn("POST", async (data: {
  idToken: string;
  company: string;
  needs: string;
  expectedUsage: string;
  contact: string;
}) => {
  const user = await auth(data.idToken);
  return ops.submitSalesRequest(user, data);
});

export const salesList = createServerFn("POST", async (data: { idToken: string }) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return ops.listSalesRequests();
});

export const salesTransition = createServerFn("POST", async (data: {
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
}) => {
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

export const salesExpirePlans = createServerFn("POST", async (data: { idToken: string }) => {
  const user = await auth(data.idToken);
  if (!user.isAdmin) throw new Error("Admin only.");
  return { expired: await ops.expireCustomPlans() };
});
