import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

const userAction = z.object({
  idToken: z.string().min(20),
  uid: z.string().trim().min(1).max(128),
  action: z.enum(["suspend", "reactivate", "makePremium", "makeFree", "grantCredits"]),
  amount: z.number().int().min(0).max(1_000_000).optional(),
});

const announcementInput = z.object({
  idToken: z.string().min(20),
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(1000),
  level: z.enum(["info", "warning", "success"]).default("info"),
});

const announcementAction = z.object({
  idToken: z.string().min(20),
  id: z.string().trim().min(1).max(128),
  action: z.enum(["activate", "deactivate", "delete"]),
});

async function requireAdmin(idToken: string) {
  const admin = await import("./firebase-admin.server");
  const user = await admin.verifyIdToken(idToken);
  const { enforceRateLimit } = await import("./guard.server");
  // Bound admin-endpoint traffic per caller regardless of outcome — a stolen
  // or expired token cannot be used to brute-force / hammer these routes.
  await enforceRateLimit("admin-fn", user.uid, 120, 60_000);
  if (!user.isAdmin) {
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      action: "admin.access_denied",
      target: "admin.functions",
    });
    throw new Error("Forbidden: administrator access required");
  }
  return { admin, user };
}

export const getAdminOverview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { admin } = await requireAdmin(data.idToken);
    const users = await admin.adminQuery({
      from: [{ collectionId: "users" }],
      limit: 500,
    });

    const total = users.length;
    const online = users.filter((u) => u.onlineStatus === true).length;
    const premium = users.filter((u) => u.subscriptionPlan && u.subscriptionPlan !== "free").length;
    const suspended = users.filter((u) => u.suspended === true).length;
    // Circulation must count BOTH buckets, otherwise the dashboard under-reports
    // every subscription credit that has been sold.
    const credits = users.reduce(
      (sum, u) => sum + (Number(u.credits) || 0) + (Number(u.subCredits) || 0),
      0,
    );

    const recent = [...users]
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
      .slice(0, 25)
      .map((u) => ({
        uid: String(u.uid ?? u.id ?? ""),
        email: String(u.email ?? ""),
        fullName: String(u.fullName ?? ""),
        subscriptionPlan: String(u.subscriptionPlan ?? "free"),
        credits: Number(u.credits) || 0,
        subCredits: Number(u.subCredits) || 0,
        userId: String(u.userId ?? ""),
        onlineStatus: u.onlineStatus === true,
        suspended: u.suspended === true,
        createdAt: String(u.createdAt ?? ""),
        lastLogin: String(u.lastLogin ?? ""),
      }));

    return { stats: { total, online, premium, suspended, credits }, recent };
  });

export const adminUpdateUser = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => userAction.parse(data))
  .handler(async ({ data }) => {
    const { admin, user } = await requireAdmin(data.idToken);
    const path = `users/${data.uid}`;
    const existing = await admin.adminGetDoc(path);
    if (!existing) throw new Error("User not found");

    // Credits always go through the ledger so the balance, the transaction log
    // and the revenue dashboard can never disagree on the amount.
    if (data.action === "grantCredits") {
      const amount = Math.max(0, Math.round(data.amount ?? 0));
      if (amount > 0) {
        const { grantCredits } = await import("./credits.server");
        await grantCredits({
          uid: data.uid,
          credits: amount,
          feature: "admin-grant",
          note: `Granted by ${user.email ?? "admin"}`,
        });
      }
      await admin.adminSetDoc(`adminLogs/${crypto.randomUUID()}`, {
        actorUid: user.uid,
        actorEmail: user.email ?? "",
        targetUid: data.uid,
        action: data.action,
        amount,
        createdAt: new Date(),
      });
      return { ok: true };
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    switch (data.action) {
      case "suspend":
        patch.suspended = true;
        break;
      case "reactivate":
        patch.suspended = false;
        break;
      case "makePremium":
        patch.subscriptionPlan = "premium";
        break;
      case "makeFree":
        patch.subscriptionPlan = "free";
        break;
      default:
        break;
    }
    await admin.adminSetDoc(path, patch);
    await admin.adminSetDoc(`adminLogs/${crypto.randomUUID()}`, {
      actorUid: user.uid,
      actorEmail: user.email ?? "",
      targetUid: data.uid,
      action: data.action,
      amount: data.amount ?? 0,
      createdAt: new Date(),
    });
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      action: `admin.user.${data.action}`,
      target: `users/${data.uid}`,
      amount: data.amount ?? 0,
    });
    return { ok: true };
  });

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

export const getAdminAnalytics = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { admin } = await requireAdmin(data.idToken);
    const analytics = await import("./analytics.server");

    const [users, usage, errors, payments, announcements] = await Promise.all([
      admin.adminQuery({ from: [{ collectionId: "users" }], limit: 1000 }),
      analytics.listUsageLogs(1000),
      analytics.listErrorLogs(100),
      analytics.listPayments(500),
      analytics.listAnnouncements(false),
    ]);

    const now = Date.now();
    const dayAgo = new Date(now - 24 * 3600 * 1000).toISOString();
    const weekAgo = new Date(now - 7 * 24 * 3600 * 1000).toISOString();
    const monthAgo = new Date(now - 30 * 24 * 3600 * 1000).toISOString();

    const activeUids = new Set(usage.filter((u) => u.createdAt >= dayAgo).map((u) => u.uid));
    const weeklyActive = new Set(usage.filter((u) => u.createdAt >= weekAgo).map((u) => u.uid));

    const signupsToday = users.filter(
      (u) => String(u.createdAt ?? "") >= new Date().toISOString().slice(0, 10),
    ).length;
    const signups30d = users.filter((u) => String(u.createdAt ?? "") >= monthAgo).length;

    const tokens = usage.reduce(
      (acc, u) => {
        acc.input += u.inputTokens;
        acc.output += u.outputTokens;
        acc.total += u.totalTokens;
        return acc;
      },
      { input: 0, output: 0, total: 0 },
    );

    const byFeature: Record<string, { requests: number; tokens: number }> = {};
    for (const row of usage) {
      const bucket = (byFeature[row.feature] ??= { requests: 0, tokens: 0 });
      bucket.requests += 1;
      bucket.tokens += row.totalTokens;
    }

    const daily: Record<string, { requests: number; tokens: number }> = {};
    for (const row of usage) {
      if (!row.createdAt || row.createdAt < monthAgo) continue;
      const bucket = (daily[dayKey(row.createdAt)] ??= { requests: 0, tokens: 0 });
      bucket.requests += 1;
      bucket.tokens += row.totalTokens;
    }
    const usageByDay = Object.entries(daily)
      .map(([day, value]) => ({ day, ...value }))
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-14);

    const revenueTotal = payments.reduce((sum, p) => sum + p.amount, 0);
    const revenue30d = payments
      .filter((p) => p.createdAt >= monthAgo)
      .reduce((sum, p) => sum + p.amount, 0);

    return {
      activity: {
        activeToday: activeUids.size,
        activeWeek: weeklyActive.size,
        signupsToday,
        signups30d,
        requests: usage.length,
        webSearches: usage.filter((u) => u.webSearch).length,
      },
      tokens,
      byFeature: Object.entries(byFeature).map(([feature, value]) => ({ feature, ...value })),
      usageByDay,
      revenue: {
        total: revenueTotal,
        last30d: revenue30d,
        transactions: payments.length,
        currency: payments[0]?.currency ?? "USD",
        recent: payments.slice(0, 10),
      },
      errors: errors.slice(0, 25),
      announcements,
    };
  });

export const adminCreateAnnouncement = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => announcementInput.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { createAnnouncement } = await import("./analytics.server");
    await createAnnouncement({ title: data.title, body: data.body, level: data.level });
    return { ok: true };
  });

export const adminManageAnnouncement = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => announcementAction.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { setAnnouncementActive, deleteAnnouncement } = await import("./analytics.server");
    if (data.action === "delete") await deleteAnnouncement(data.id);
    else await setAnnouncementActive(data.id, data.action === "activate");
    return { ok: true };
  });

export const listActiveAnnouncements = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { listAnnouncements } = await import("./analytics.server");
    return { announcements: (await listAnnouncements(true)).slice(0, 3) };
  } catch {
    return { announcements: [] };
  }
});
