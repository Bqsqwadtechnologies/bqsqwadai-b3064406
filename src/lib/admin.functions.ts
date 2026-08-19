import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { verifyIdToken } from "@/lib/firebase-admin.server";

const tokenOnly = z.object({ idToken: z.string().min(20) });

/**
 * Authoritative admin check.
 */
export const checkAdminStatus = createServerFn({ method: "POST" })
  .inputValidator(tokenOnly)
  .handler(async ({ data }) => {
    try {
      const user = await verifyIdToken(data.idToken);
      return { isAdmin: user.isAdmin };
    } catch (error) {
      console.error("Admin check failed:", error);
      return { isAdmin: false };
    }
  });

export const listActiveAnnouncements = createServerFn({ method: "GET" })
  .handler(async () => {
    try {
      const { adminListDocs } = await import("./firebase-admin.server");
      const docs = await adminListDocs("announcements");
      return { announcements: docs.filter(d => d.active !== false) };
    } catch (e) {
      return { announcements: [] };
    }
  });

export const getAdminOverview = createServerFn({ method: "POST" })
  .inputValidator(tokenOnly)
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Unauthorized");

    const [users, announcements, usage] = await Promise.all([
      admin.adminListDocs("users"),
      admin.adminListDocs("announcements"),
      admin.adminListDocs("usage_logs"),
    ]);

    return {
      stats: {
        totalUsers: users.length,
        activeToday: users.filter(u => u.lastLogin && new Date(u.lastLogin).toDateString() === new Date().toDateString()).length,
        premiumUsers: users.filter(u => u.subscriptionPlan !== "free").length,
      },
      activity: usage.slice(0, 10),
      usageByDay: [],
      tokens: { input: 0, output: 0, total: 0 },
      byFeature: [],
      revenue: { daily: 0, weekly: 0, monthly: 0, total: 0 },
      announcements: announcements,
      errors: [],
      recent: users.slice(0, 5),
    };
  });

export const getAdminAnalytics = createServerFn({ method: "POST" })
  .inputValidator(tokenOnly)
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Unauthorized");
    return { metrics: [] };
  });

export const adminCreateAnnouncement = createServerFn({ method: "POST" })
  .inputValidator(z.object({ idToken: z.string(), title: z.string(), content: z.string() }))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Unauthorized");
    await admin.adminSetDoc(`announcements/${Date.now()}`, { 
      title: data.title, 
      content: data.content, 
      active: true,
      createdAt: new Date().toISOString()
    });
    return { success: true };
  });

export const adminManageAnnouncement = createServerFn({ method: "POST" })
  .inputValidator(z.object({ idToken: z.string(), id: z.string(), active: z.boolean() }))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Unauthorized");
    await admin.adminSetDoc(`announcements/${data.id}`, { active: data.active });
    return { success: true };
  });

export const adminUpdateUser = createServerFn({ method: "POST" })
  .inputValidator(z.object({ idToken: z.string(), targetUid: z.string(), patch: z.record(z.any()) }))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Unauthorized");
    await admin.adminSetDoc(`users/${data.targetUid}`, data.patch);
    return { success: true };
  });
