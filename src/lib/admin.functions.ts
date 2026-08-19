import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getFirebaseAuthAdmin } from "@/lib/firebase.server";

/**
 * Validates if a user has admin privileges.
 * This is the source of truth for admin authorization.
 */
export const checkAdminStatus = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ uid: z.string() }).parse(d))
  .handler(async ({ data }) => {
    try {
      const auth = getFirebaseAuthAdmin();
      const user = await auth.getUser(data.uid);
      
      // Admin check logic: 
      // 1. Custom claim 'admin' is true
      // 2. Or the email matches the primary admin email
      const isAdmin = user.customClaims?.admin === true || 
                     user.email === "admin@bqsqwadai.com"; // Canonical admin email
                     
      return { isAdmin };
    } catch (error) {
      console.error("Admin check failed:", error);
      return { isAdmin: false };
    }
  });
