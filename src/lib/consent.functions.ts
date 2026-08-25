import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Public copy — needed before sign-in (signup screen, cookie banner). */
export const getPublicConsentCopy = createServerFn({ method: "GET" }).handler(async () => {
  const { getConsentCopy } = await import("./consent.server");
  return getConsentCopy();
});

/** The signed-in user's own consent state plus the current copy. */
export const getMyConsent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string() }).parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("./firebase-admin.server");
    const { getConsentCopy, getUserConsent } = await import("./consent.server");
    const user = await verifyIdToken(data.idToken);
    const [copy, consent] = await Promise.all([getConsentCopy(), getUserConsent(user.uid)]);
    return { copy, consent };
  });

export const saveMyConsent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string(),
        privacyAccepted: z.boolean().optional(),
        aiImprovement: z.enum(["accepted", "rejected"]).optional(),
        cookies: z.object({ analytics: z.boolean(), preferences: z.boolean() }).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("./firebase-admin.server");
    const { recordUserConsent } = await import("./consent.server");
    const user = await verifyIdToken(data.idToken);
    return recordUserConsent(user.uid, {
      ...(data.privacyAccepted !== undefined ? { privacyAccepted: data.privacyAccepted } : {}),
      ...(data.aiImprovement ? { aiImprovement: data.aiImprovement } : {}),
      ...(data.cookies ? { cookies: data.cookies } : {}),
    });
  });

/* -------------------------------- Admin --------------------------------- */

export const getAdminConsentCenter = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string() }).parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    await requirePermission(data.idToken, "system.manage");
    const { getConsentCopy } = await import("./consent.server");
    const { adminListDocs } = await import("./firebase-admin.server");
    const [copy, users, events] = await Promise.all([
      getConsentCopy(),
      adminListDocs("users").catch(() => [] as Array<Record<string, unknown>>),
      adminListDocs("consentEvents").catch(() => [] as Array<Record<string, unknown>>),
    ]);

    let privacyAccepted = 0;
    let improvementAccepted = 0;
    let improvementRejected = 0;
    let improvementUndecided = 0;
    for (const user of users) {
      const consent = (user.consent ?? {}) as Record<string, unknown>;
      if (typeof consent.privacyAcceptedAt === "string") privacyAccepted += 1;
      if (consent.aiImprovement === "accepted" || user.improveAiEnabled === true)
        improvementAccepted += 1;
      else if (consent.aiImprovement === "rejected") improvementRejected += 1;
      else improvementUndecided += 1;
    }

    return {
      copy,
      totals: {
        users: users.length,
        privacyAccepted,
        improvementAccepted,
        improvementRejected,
        improvementUndecided,
        auditEvents: events.length,
      },
    };
  });

export const saveAdminConsentCopy = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string(),
        privacyTitle: z.string().max(200).optional(),
        privacyBody: z.string().max(8000).optional(),
        improvementTitle: z.string().max(200).optional(),
        improvementBody: z.string().max(8000).optional(),
        cookieTitle: z.string().max(200).optional(),
        cookieBody: z.string().max(8000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    const identity = await requirePermission(data.idToken, "system.manage");
    const { updateConsentCopy } = await import("./consent.server");
    const { idToken: _token, ...patch } = data;
    return updateConsentCopy(patch, identity.email ?? "admin");
  });
