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
    
    // Return dummy data for now to satisfy the type
    return {
      stats: { total: 0, online: 0, premium: 0, suspended: 0, credits: 0 },
      recent: [] as any[]
    };
  });

export const getAdminOverview = adminGetOverview;

export const getAdminAnalytics = createServerFn({ method: "POST" })
  .inputValidator((data) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "analytics.read");
    
    return {
      activity: { activeToday: 0, activeWeek: 0, signupsToday: 0, requests: 0, webSearches: 0 },
      usageByDay: [] as any[],
      tokens: { input: 0, output: 0, total: 0 },
      byFeature: [] as any[],
      revenue: { currency: "USD", total: 0, last30d: 0, transactions: 0, recent: [] as any[] },
      announcements: [] as any[],
      errors: [] as any[]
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
    return { success: true };
  });

export const listActiveAnnouncements = createServerFn({ method: "GET" })
  .handler(async () => {
    return { announcements: [] };
  });
