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
    
    const { listPayments, listUsageLogs, listAnnouncements } = await import("./analytics.server");
    const { adminQuery } = await import("./firebase-admin.server");
    
    const [payments, logs, userDocs, announcements] = await Promise.all([
      listPayments(100),
      listUsageLogs(100),
      adminQuery({ from: [{ collectionId: "users" }], limit: 2000 }),
      listAnnouncements(),
    ]);

    const stats = {
      total: userDocs.length,
      online: userDocs.filter((u: any) => u.onlineStatus).length,
      premium: userDocs.filter((u: any) => u.subscriptionPlan === "premium" || u.plan === "premium")
        .length,
      suspended: userDocs.filter((u: any) => u.suspended).length,
      credits: userDocs.reduce((sum: number, u: any) => sum + (Number(u.credits) || 0), 0),
    };
    
    return {
      stats,
      recent: userDocs.slice(0, 50).map((u: any) => ({
        uid: u.id,
        fullName: u.fullName || u.displayName || u.email?.split('@')[0] || 'User',
        email: u.email,
        subscriptionPlan: u.subscriptionPlan || 'free',
        credits: Number(u.credits) || 0,
        suspended: !!u.suspended,
        onlineStatus: !!u.onlineStatus
      })),
      announcements
    };
  });

export const getAdminOverview = adminGetOverview;

export const getAdminAnalytics = createServerFn({ method: "POST" })
  .inputValidator((data) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "analytics.read");
    
    const { listPayments, listUsageLogs, listErrorLogs, listAnnouncements } = await import("./analytics.server");
    const { adminQuery } = await import("./firebase-admin.server");
    const [payments, logs, errors, userDocs, announcements] = await Promise.all([
      listPayments(2000),
      listUsageLogs(2000),
      listErrorLogs(500),
      adminQuery({ from: [{ collectionId: "users" }], limit: 2000 }),
      listAnnouncements(),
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
      usageByDay: Array.from({ length: 14 }).map((_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (13 - i));
        const day = d.toISOString().split('T')[0];
        const dayLogs = logs.filter((l: any) => l.createdAt?.startsWith(day));
        return {
          day,
          requests: dayLogs.length,
          tokens: dayLogs.reduce((sum, l: any) => sum + (l.totalTokens || 0), 0)
        };
      }),
      tokens: { 
        input: logs.reduce((sum: number, l: any) => sum + (l.inputTokens || 0), 0),
        output: logs.reduce((sum: number, l: any) => sum + (l.outputTokens || 0), 0),
        total: logs.reduce((sum: number, l: any) => sum + (l.totalTokens || 0), 0)
      },
      byFeature: Object.entries(
        logs.reduce((acc: Record<string, any>, l: any) => {
          const feat = l.feature || 'chat';
          if (!acc[feat]) acc[feat] = { requests: 0, tokens: 0 };
          acc[feat].requests++;
          acc[feat].tokens += (l.totalTokens || 0);
          return acc;
        }, {})
      ).map(([feature, stats]: [string, any]) => ({ feature, ...stats })),
      revenue: { 
        currency: "USD", 
        total: totalRevenue, 
        last30d: totalRevenue * 0.8, 
        transactions: payments.length, 
        recent: payments.slice(0, 20) 
      },
      announcements,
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
    const { createAnnouncement } = await import("./analytics.server");
    await createAnnouncement({
      title: data.title,
      body: data.body,
      level: data.level === "critical" ? "warning" : data.level as any
    });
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
    const { setAnnouncementActive, deleteAnnouncement } = await import("./analytics.server");
    if (data.action === "activate") await setAnnouncementActive(data.id, true);
    else if (data.action === "deactivate") await setAnnouncementActive(data.id, false);
    else if (data.action === "delete") await deleteAnnouncement(data.id);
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
      const { grantCredits, LEDGER_TYPES } = await import("./credits.server");
      const { getFirebaseAuth } = await import("./firebase");
      const current = getFirebaseAuth().currentUser;

      await grantCredits({
        uid: data.uid,
        credits: data.amount,
        feature: "admin-grant",
        reason: "Administrative manual grant from Control Center",
        adminUid: current?.uid || "system",
        note: `Admin grant to user ${data.uid}`,
      });
    }

    return { success: true };
  });

export const listActiveAnnouncements = createServerFn({ method: "GET" })
  .handler(async () => {
    const { listAnnouncements } = await import("./analytics.server");
    const announcements = await listAnnouncements(true);
    return { announcements };
  });
