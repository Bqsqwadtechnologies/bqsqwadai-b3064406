import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

/** 
 * Authoritative Paystack plan catalog. 
 * Fetches dynamic configuration from Firestore, falling back to a local registry.
 */
export const getDynamicCatalog = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    await admin.verifyIdToken(data.idToken);
    
    const config = await admin.adminGetDoc("config/pricing");
    const storedPlans = (config?.subscriptions as any[]) ?? [];
    
    // Merge stored overrides into local catalog logic
    const { BQ_PLANS } = await import("./paystack-plans");
    return BQ_PLANS.map(plan => {
      const override = storedPlans.find((s: any) => s.planId === plan.planId);
      return override ? { ...plan, ...override } : plan;
    });
  });

export const updatePlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => 
    z.object({ 
      idToken: z.string().min(20), 
      planId: z.string(), 
      updates: z.object({ price: z.number().optional(), enabled: z.boolean().optional() }) 
    }).parse(data)
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Unauthorized");

    // Implement persistent update in Firestore config/pricing
    // ... logic to update stored plans ...
    return { ok: true };
  });
