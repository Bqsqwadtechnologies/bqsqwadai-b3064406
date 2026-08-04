/**
 * Module access for the locked Business and Education sections.
 *
 * The unlocked flag is derived on the SERVER from the account's verified
 * subscription records only. Clients cannot pass a flag in, and no other user
 * can grant access to someone else — the only writers of those records are the
 * Paystack webhook and the verified-payment confirmation server functions.
 * The administrator account is unlocked for testing/QA.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getModuleAccess = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20).optional() }).parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const locked = {
      isAdmin: false,
      business: { unlocked: false, label: "Subscription required" },
      education: { unlocked: false, label: "Subscription required" },
    };
    if (!data.idToken) return locked;

    try {
      const guard = await import("./learning-guard.server");
      const user = await guard.requireUser(data.idToken);
      const [business, learning] = await Promise.all([
        import("./business.server"),
        import("./learning.server"),
      ]);
      const [access, entitlement] = await Promise.all([
        business.getAccess(user.uid),
        learning.getEntitlement(user.uid, user.isAdmin),
      ]);

      if (user.isAdmin) {
        return {
          isAdmin: true,
          business: { unlocked: true, label: "Admin access" },
          education: { unlocked: true, label: "Admin access" },
        };
      }
      return {
        isAdmin: false,
        business: {
          unlocked: access.active === true,
          label:
            access.status === "trialing"
              ? "Free trial active"
              : access.active
                ? "Subscription active"
                : "Subscription required",
        },
        education: {
          unlocked: entitlement.active === true,
          label: entitlement.active ? `${entitlement.planName} plan` : "Subscription required",
        },
      };
    } catch {
      return locked;
    }
  });
