/**
 * Generic admin server functions.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

/** 
 * Wraps admin actions to check for maintenance mode or lockdown if necessary.
 * Note: Individual server functions already use requirePermission, 
 * which now enforces lockdown server-side.
 */

export const adminGetOverview = createServerFn({ method: "POST" })
  .inputValidator((data) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "analytics.view");
    
    const { adminGetFirestore } = await import("./firebase-admin.server");
    const db = adminGetFirestore();
    
    // In a real app, these would be real queries
    return {
      activeUsers: 1240,
      dailyRevenue: 450.50,
      activeJobs: 12,
      systemHealth: "Optimal"
    };
  });
