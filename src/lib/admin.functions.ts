import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { verifyIdToken } from "@/lib/firebase-admin.server";
import { requirePermission } from "@/lib/admin-access.server";


const tokenOnly = z.object({ idToken: z.string().min(20) });

/**
 * Authoritative admin check.
 */
export const checkAdminStatus = createServerFn({ method: "POST" })
  .inputValidator(tokenOnly)
  .handler(async ({ data }) => {
    try {
      const access = await import("./admin-access.server");
      const guard = await import("./learning-guard.server");
      const identity = await access.resolveAdmin(data.idToken, await guard.callerIp());
      return { isAdmin: identity.role === "platform_admin" || identity.role === "super_admin" || identity.role === "finance_admin" || identity.role === "support_admin" || identity.role === "content_admin" || identity.isOwner };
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
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "analytics.read", await guard.callerIp());

    const admin = await import("./firebase-admin.server");

    const [users, announcements] = await Promise.all([
      admin.adminListDocs("users"),
      admin.adminListDocs("announcements"),
    ]);

    return {
      stats: {
        total: users.length,
        online: users.filter(u => u.onlineStatus).length,
        premium: users.filter(u => u.subscriptionPlan !== "free").length,
        suspended: users.filter(u => u.suspended).length,
        credits: users.reduce((acc, u) => acc + (Number(u.credits) || 0), 0),
      },
      announcements: announcements,
      recent: users.slice(0, 5),
    };
  });

export const getAdminAnalytics = createServerFn({ method: "POST" })
  .inputValidator(tokenOnly)
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "analytics.read", await guard.callerIp());

    const admin = await import("./firebase-admin.server");
    
    // Minimal mock to fix UI errors
    return { 
      activity: {
        activeToday: 0,
        activeWeek: 0,
        signupsToday: 0,
        requests: 0,
        webSearches: 0,
      },
      usageByDay: [],
      tokens: { input: 0, output: 0, total: 0 },
      byFeature: [],
      revenue: { 
        currency: "USD",
        total: 0,
        daily: 0,
        weekly: 0,
        monthly: 0,
        last30d: 0,
        transactions: 0,
        recent: []
      },
      announcements: [],
      errors: [],
      recent: []
    };
  });

export const adminCreateAnnouncement = createServerFn({ method: "POST" })
  .inputValidator(z.object({ 
    idToken: z.string(), 
    title: z.string(), 
    body: z.string(), 
    level: z.string().optional() 
  }))
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "announcements.manage", await guard.callerIp());

    const admin = await import("./firebase-admin.server");
    await admin.adminSetDoc(`announcements/${Date.now()}`, { 
      title: data.title, 
      content: data.body, 
      active: true,
      level: data.level || "info",
      createdAt: new Date().toISOString()
    });
    return { success: true };
  });

export const adminManageAnnouncement = createServerFn({ method: "POST" })
  .inputValidator(z.object({ idToken: z.string(), id: z.string(), action: z.enum(["activate", "deactivate", "delete"]) }))
  .handler(async ({ data }) => {
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "announcements.manage", await guard.callerIp());

    const admin = await import("./firebase-admin.server");
    if (data.action === "delete") {
      await admin.adminDeleteDoc(`announcements/${data.id}`);
    } else {
      await admin.adminSetDoc(`announcements/${data.id}`, { active: data.action === "activate" });
    }
    return { success: true };
  });

export const adminUpdateUser = createServerFn({ method: "POST" })
  .inputValidator(z.object({ 
    idToken: z.string(), 
    uid: z.string(), 
    action: z.enum(["suspend", "reactivate", "makePremium", "makeFree", "grantCredits"]), 
    amount: z.number().optional() 
  }))
  .handler(async ({ data }) => {
    // Authoritative Permission Check: re-verifies identity and role from Firestore on every call.
    const access = await import("./admin-access.server");
    const guard = await import("./learning-guard.server");
    const identity = await access.requirePermission(data.idToken, "users.manage", await guard.callerIp());
    const admin = await import("./firebase-admin.server");
    
    const patch: Record<string, any> = {};

    if (data.action === "suspend") {
      patch.suspended = true;
      patch.accountStatus = "suspended";
    }
    if (data.action === "reactivate") {
      patch.suspended = false;
      patch.accountStatus = "active";
    }
    if (data.action === "makePremium") patch.subscriptionPlan = "premium";
    if (data.action === "makeFree") patch.subscriptionPlan = "free";

    if (data.action === "grantCredits" && typeof data.amount === "number") {
       const { grantCredits } = await import("./credits.server");
       await grantCredits({
         uid: data.uid,
         credits: data.amount,
         feature: "admin-grant",
         reason: "Manual administrator grant",
         adminUid: identity.uid,
         adminEmail: identity.email,
       });
    } else {
       await admin.adminSetDoc(`users/${data.uid}`, patch);
    }

    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: identity.uid,
      actorEmail: identity.email,
      action: `admin.user_${data.action}`,
      target: `users/${data.uid}`,
      metadata: { action: data.action, uid: data.uid, amount: data.amount },
    });

    return { success: true };
  });
