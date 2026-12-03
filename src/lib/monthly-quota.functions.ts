import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getFeatureQuotaStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().optional(),
        feature: z.enum(["lifematters", "learning", "companion"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    let uid = "GUEST";
    if (data.idToken && data.idToken.length > 20) {
      try {
        const { verifyIdToken } = await import("./firebase-admin.server");
        const user = await verifyIdToken(data.idToken);
        uid = user.uid;
      } catch {
        uid = "GUEST";
      }
    }

    const { getQuotaStatusForUser } = await import("./monthly-quota.server");
    return getQuotaStatusForUser(uid, data.feature);
  });
