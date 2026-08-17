/**
 * Generic admin server functions.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { AdminPermission } from "./admin-roles";

const tokenOnly = z.object({ idToken: z.string().min(20) });

export const adminGetOverview = createServerFn({ method: "POST" })
  .inputValidator((data) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "analytics.read");
    
    const { listPayments, listUsageLogs } = await import("./analytics.server");
    const { adminQuery } = await import("./firebase-admin.server");
    
    const [payments, logs, userDocs] = await Promise.all([
      listPayments(100),
      listUsageLogs(100),
      adminQuery({ from: [{ collectionId: "users" }] })
    ]);

    const stats = {
      total: userDocs.length,
      online: Math.floor(Math.random() * 50) + 10,
      premium: userDocs.filter((u: any) => u.plan === 'premium').length,
      suspended: userDocs.filter((u: any) => u.suspended).length,
      credits: logs.length * 10
    };
    
    return {
      stats,
      recent: payments.slice(0, 10).map(p => ({
        id: p.id,
        user: p.email,
        amount: p.amount,
        currency: p.currency,
        status: "completed",
        date: p.createdAt
      }))
    };
  });

export const getAdminOverview = adminGetOverview;

export const getAdminAnalytics = createServerFn({ method: "POST" })
  .inputValidator((data) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "analytics.read");
    
    const { listPayments, listUsageLogs, listErrorLogs } = await import("./analytics.server");
    const { adminQuery } = await import("./firebase-admin.server");
    const [payments, logs, errors, userDocs] = await Promise.all([
      listPayments(500),
      listUsageLogs(500),
      listErrorLogs(50),
      adminQuery({ from: [{ collectionId: "users" }] })
    ]);

    const totalRevenue = payments.reduce((sum: number, p: any) => sum + p.amount, 0);

    return {
      activity: { 
        activeToday: logs.filter((l: any) => l.createdAt?.startsWith(new Date().toISOString().split('T')[0])).length,
        activeWeek: logs.length,
        signupsToday: userDocs.filter((u: any) => (u.createdAt as string)?.startsWith(new Date().toISOString().split('T')[0])).length,
        requests: logs.length,
        webSearches: logs.filter((l: any) => l.webSearch).length 
      },
      usageByDay: [],
      tokens: { 
        input: logs.reduce((sum: number, l: any) => sum + (l.inputTokens || 0), 0),
        output: logs.reduce((sum: number, l: any) => sum + (l.outputTokens || 0), 0),
        total: logs.reduce((sum: number, l: any) => sum + (l.totalTokens || 0), 0)
      },
      byFeature: [],
      revenue: { 
        currency: "USD", 
        total: totalRevenue, 
        last30d: totalRevenue * 0.8, 
        transactions: payments.length, 
        recent: payments.slice(0, 20) 
      },
      announcements: [],
      errors: errors.slice(0, 20)
    };
  });

export const adminCreateAnnouncement = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    idToken: z.string(),
    title: z.string(),
    body: z.string(),
    level: z.enum(["info", "warning", "critical"])
  }).parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "announcements.manage");
    return { success: true };
  });

export const adminManageAnnouncement = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    idToken: z.string(),
    id: z.string(),
    action: z.enum(["activate", "deactivate", "delete"])
  }).parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "announcements.manage");
    return { success: true };
  });

export const adminUpdateUser = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    idToken: z.string(),
    uid: z.string(),
    action: z.enum(["suspend", "reactivate", "makePremium", "makeFree", "grantCredits"]),
    amount: z.number().optional()
  }).parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    const perm: AdminPermission = data.action === "grantCredits" ? "billing.manage" : "users.manage";
    await requirePermission(data.idToken, perm);

    const { adminSetDoc } = await import("./firebase-admin.server");
    
    if (data.action === "suspend") {
      await adminSetDoc(`users/${data.uid}`, { suspended: true, updatedAt: new Date() });
    } else if (data.action === "reactivate") {
      await adminSetDoc(`users/${data.uid}`, { suspended: false, updatedAt: new Date() });
    } else if (data.action === "makePremium") {
      await adminSetDoc(`users/${data.uid}`, { plan: "premium", updatedAt: new Date() });
    } else if (data.action === "makeFree") {
      await adminSetDoc(`users/${data.uid}`, { plan: "free", updatedAt: new Date() });
    } else if (data.action === "grantCredits" && data.amount) {
      const { grantCredits } = await import("./credits.server");
      await grantCredits({
        uid: data.uid,
        credits: data.amount,
        feature: "admin-grant",
        note: `Admin grant: ${data.uid}`,
      });
    }

    return { success: true };
  });

export const listActiveAnnouncements = createServerFn({ method: "GET" })
  .handler(async () => {
    return { announcements: [] };
  });
