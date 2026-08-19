import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { verifyIdToken } from "@/lib/firebase-admin.server";

/**
 * Validates if a user has admin privileges.
 * This is the source of truth for admin authorization.
 */
export const checkAdminStatus = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ idToken: z.string() }).parse(d))
  .handler(async ({ data }) => {
    try {
      const user = await verifyIdToken(data.idToken);
      return { isAdmin: user.isAdmin };
    } catch (error) {
      console.error("Admin check failed:", error);
      return { isAdmin: false };
    }
  });

/**
 * Mocking missing functions to fix build errors while we consolidate.
 */
export const listActiveAnnouncements = createServerFn({ method: "GET" })
  .handler(async () => {
    return [];
  });

export const adminCreateAnnouncement = createServerFn({ method: "POST" })
  .inputValidator((d) => z.any().parse(d))
  .handler(async () => {
    return { success: true };
  });

export const adminManageAnnouncement = createServerFn({ method: "POST" })
  .inputValidator((d) => z.any().parse(d))
  .handler(async () => {
    return { success: true };
  });

export const adminUpdateUser = createServerFn({ method: "POST" })
  .inputValidator((d) => z.any().parse(d))
  .handler(async () => {
    return { success: true };
  });

export const getAdminAnalytics = createServerFn({ method: "POST" })
  .inputValidator((d) => z.any().parse(d))
  .handler(async () => {
    return {};
  });

export const getAdminOverview = createServerFn({ method: "POST" })
  .inputValidator((d) => z.any().parse(d))
  .handler(async () => {
    return {};
  });
