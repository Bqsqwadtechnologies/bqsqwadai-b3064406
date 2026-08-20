/**
 * Configuration API — the only way the app reads or writes live configuration.
 *
 *   getPublicConfiguration()  public, safe fields only
 *   getAdminConfiguration()   administrator, editable values
 *   updateConfiguration()     administrator, validated + audited write
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const rate = z.number().min(0.0001).max(100_000);
const seconds = z.number().int().min(1).max(3_600);
const quad = z.object({
  standard: rate,
  hd: rate,
  "2k": rate,
  "4k": rate,
});

const patchSchema = z.object({
  video: z.object({ rates: quad.optional(), maxSeconds: seconds.optional() }).optional(),
  videoEdit: z.object({ rates: quad.optional(), maxSeconds: seconds.optional() }).optional(),
  animation: z
    .object({ creditsPerSecond: rate.optional(), maxSeconds: seconds.optional() })
    .optional(),
  image: quad.optional(),
  music: quad.optional(),
  camera: quad.optional(),
});

/** Public: credit costs, active plans and enabled features. No secrets. */
export const getPublicConfiguration = createServerFn({ method: "GET" }).handler(async () => {
  const { getPublicConfiguration: read } = await import("./system-config.server");
  return read();
});

export const getAdminConfiguration = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin && !user.isSuperAdmin) throw new Error("Forbidden: administrator access required");
    const { getAdminConfiguration: read } = await import("./system-config.server");
    return read();
  });

/**
 * Saves generation credit costs. Rejects non-admins, validates every value,
 * writes, re-reads to confirm, audits, and returns the confirmed configuration.
 */
export const updateConfiguration = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        patch: patchSchema,
        expectedVersion: z.string().max(64).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    if (!user.isAdmin && !user.isSuperAdmin) throw new Error("Forbidden: administrator access required");
    const { updateGenerationPricing } = await import("./system-config.server");
    return updateGenerationPricing({
      patch: data.patch,
      actor: { uid: user.uid, email: user.email ?? null },
      ...(data.expectedVersion ? { expectedVersion: data.expectedVersion } : {}),
    });
  });
