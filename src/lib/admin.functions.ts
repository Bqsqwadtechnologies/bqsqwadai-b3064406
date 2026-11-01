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
      return { isAdmin: true, role: identity.role };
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

    const [usersRaw, announcements] = await Promise.all([
      admin.adminQuery({ from: [{ collectionId: "users" }], limit: 1_000 }),
      admin.adminListDocs("announcements"),
    ]);
    const users = usersRaw
      .map((u) => ({
        ...u,
        uid: String(u.uid ?? u.id ?? ""),
        email: String(u.email ?? ""),
        fullName: String(u.fullName ?? u.displayName ?? u.name ?? ""),
        subscriptionPlan: String(u.subscriptionPlan ?? "free"),
        suspended: u.suspended === true || u.accountStatus === "suspended",
        onlineStatus: u.onlineStatus === true,
        credits: Number(u.credits) || 0,
        subCredits: Number(u.subCredits) || 0,
        createdAt: String(u.createdAt ?? ""),
      }))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    return {
      stats: {
        total: users.length,
        online: users.filter((u) => u.onlineStatus).length,
        premium: users.filter((u) => u.subscriptionPlan !== "free" && u.subscriptionPlan !== "").length,
        suspended: users.filter((u) => u.suspended).length,
        credits: users.reduce((acc, u) => acc + u.credits + u.subCredits, 0),
      },
      announcements,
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
    const credits = await import("./credits.server");

    const [usersRaw, usageRaw, issuesRaw, announcementsRaw, purchases] = await Promise.all([
      admin.adminQuery({ from: [{ collectionId: "users" }], limit: 1_000 }),
      admin.adminQuery({
        from: [{ collectionId: "providerUsage" }],
        orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
        limit: 2_000,
      }).catch(() => []),
      admin.adminQuery({
        from: [{ collectionId: "adminIssues" }],
        orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
        limit: 100,
      }).catch(() => []),
      admin.adminListDocs("announcements").catch(() => []),
      credits.listPurchases(undefined, 500).catch(() => []),
    ]);
    const users = usersRaw as Array<Record<string, unknown>>;
    const usage = usageRaw as Array<Record<string, unknown>>;
    const issues = issuesRaw as Array<Record<string, unknown>>;
    const announcements = announcementsRaw as Array<Record<string, unknown>>;
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const todayStart = new Date(now);
    todayStart.setUTCHours(0, 0, 0, 0);
    const today = todayStart.getTime();
    const weekStart = now - 7 * dayMs;
    const monthStart = now - 30 * dayMs;
    const timeOf = (value: unknown): number => {
      if (typeof value === "number" && Number.isFinite(value)) return value;
      const parsed = Date.parse(String(value ?? ""));
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const numeric = (value: unknown) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    };
    const usageTime = (row: Record<string, unknown>) =>
      timeOf(row.createdAt ?? row.timestamp ?? row.completedAt);
    const userActivityTime = (row: Record<string, unknown>) =>
      Math.max(timeOf(row.lastActiveAt), timeOf(row.lastLogin));
    const activeToday = users.filter((u) => userActivityTime(u) >= today).length;
    const activeWeek = users.filter((u) => userActivityTime(u) >= weekStart).length;
    const signupsToday = users.filter((u) => {
      const created = timeOf(u.createdAt);
      return created >= today && created <= now;
    }).length;

    const usageByDay = Array.from({ length: 14 }, (_, index) => {
      const date = new Date(today - (13 - index) * dayMs);
      return { day: date.toISOString().slice(0, 10), requests: 0, tokens: 0 };
    });
    const dayBuckets = new Map(usageByDay.map((row) => [row.day, row]));
    const featureBuckets = new Map<string, { feature: string; requests: number; tokens: number }>();
    let inputTokens = 0;
    let outputTokens = 0;
    let webSearches = 0;
    let requestsToday = 0;

    for (const row of usage) {
      const created = usageTime(row);
      const feature = String(row.feature ?? row.modality ?? "unknown");
      const input = numeric(row.inputTokens);
      const output = numeric(row.outputTokens);
      const tokens = input + output;
      inputTokens += input;
      outputTokens += output;
      if (created >= today) requestsToday += 1;
      if (/search|tavily/i.test(feature) || /tavily/i.test(String(row.providerId ?? row.provider ?? ""))) {
        webSearches += 1;
      }
      const featureBucket = featureBuckets.get(feature) ?? { feature, requests: 0, tokens: 0 };
      featureBucket.requests += 1;
      featureBucket.tokens += tokens;
      featureBuckets.set(feature, featureBucket);
      const day = created > 0 ? new Date(created).toISOString().slice(0, 10) : "";
      const bucket = dayBuckets.get(day);
      if (bucket) {
        bucket.requests += 1;
        bucket.tokens += tokens;
      }
    }

    const completedPurchases = (purchases as unknown as Array<Record<string, unknown>>)
      .filter((p) => String(p.status ?? "").toLowerCase() === "completed")
      .map((p): Record<string, unknown> & { _time: number } => ({ ...p, _time: timeOf(p.completedAt ?? p.createdAt ?? p.updatedAt) }))
      .sort((a, b) => Number(b._time) - Number(a._time));
    const currencyCounts = new Map<string, number>();
    for (const purchase of completedPurchases) {
      const currency = String(purchase.currency ?? "USD").toUpperCase();
      currencyCounts.set(currency, (currencyCounts.get(currency) ?? 0) + 1);
    }
    const currency = [...currencyCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
    const sameCurrencyPurchases = completedPurchases.filter(
      (p) => String(p.currency ?? "USD").toUpperCase() === currency,
    );
    const purchaseAmount = (p: Record<string, unknown>) => numeric(p.amount ?? p.paidAmount ?? p.total);
    const revenueTotal = sameCurrencyPurchases.reduce((sum, p) => sum + purchaseAmount(p), 0);
    const revenueLast30 = sameCurrencyPurchases
      .filter((p) => Number(p._time) >= monthStart)
      .reduce((sum, p) => sum + purchaseAmount(p), 0);
    const recentPurchases = sameCurrencyPurchases.slice(0, 10).map((p) => ({
      id: String(p.id ?? ""),
      uid: String(p.uid ?? ""),
      email: String(p.email ?? ""),
      kind: String(p.kind ?? p.type ?? "purchase"),
      currency,
      amount: purchaseAmount(p),
    }));
    const errors = issues
      .filter((row) => {
        const severity = String(row.severity ?? row.level ?? "").toLowerCase();
        return severity === "error" || severity === "critical" || row.status === 500;
      })
      .slice(0, 20)
      .map((row) => ({
        id: String(row.id ?? ""),
        message: String(row.message ?? row.safeCode ?? row.code ?? "Recorded issue"),
        source: String(row.source ?? row.route ?? row.category ?? "unknown"),
        uid: String(row.uid ?? ""),
        createdAt: String(row.createdAt ?? ""),
      }));

    return {
      activity: { activeToday, activeWeek, signupsToday, requests: requestsToday, webSearches },
      usageByDay,
      tokens: { input: inputTokens, output: outputTokens, total: inputTokens + outputTokens },
      byFeature: [...featureBuckets.values()].sort((a, b) => b.requests - a.requests).slice(0, 12),
      revenue: {
        currency,
        total: revenueTotal,
        daily: sameCurrencyPurchases.filter((p) => Number(p._time) >= today).reduce((sum, p) => sum + purchaseAmount(p), 0),
        weekly: sameCurrencyPurchases.filter((p) => Number(p._time) >= weekStart).reduce((sum, p) => sum + purchaseAmount(p), 0),
        monthly: revenueLast30,
        last30d: revenueLast30,
        transactions: sameCurrencyPurchases.length,
        recent: recentPurchases,
      },
      announcements: announcements.map((a) => ({
        id: String(a.id ?? ""),
        title: String(a.title ?? ""),
        body: String(a.content ?? a.body ?? ""),
        active: a.active !== false,
      })),
      errors,
      recent: [],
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
