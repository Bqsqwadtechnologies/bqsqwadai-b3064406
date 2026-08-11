/**
 * HeyGen avatar-video server functions. Thin wrappers only — all logic lives in
 * `heygen-actions.server.ts` so the server-fn splitter never loses a sibling.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const auth = z.object({ idToken: z.string().min(20) });

const quality = z.enum(["standard", "1080p", "2k", "4k"]);
const aspect = z.enum(["16:9", "9:16", "1:1", "4:5", "5:4", "auto"]);

const startInput = auth.extend({
  typeId: z.string().trim().min(2).max(40),
  quality: quality.default("1080p"),
  aspect: aspect.default("16:9"),
  text: z.string().trim().min(3).max(8000),
  avatarIds: z.array(z.string().trim().min(4).max(80)).max(3).default([]),
  voiceId: z.string().trim().max(80).nullish(),
  seconds: z.number().min(4).max(300).optional(),
  scenes: z
    .array(
      z.object({
        script: z.string().trim().min(2).max(4000),
        avatarId: z.string().trim().max(80).nullish(),
        voiceId: z.string().trim().max(80).nullish(),
      }),
    )
    .max(8)
    .optional(),
  requestId: z.string().trim().min(6).max(80).optional(),
});

/** Everything the studio UI needs: tiers, prices, avatars, voices, balance. */
export const heygenStudio = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.parse(data))
  .handler(async ({ data }) => {
    const { runHeygenStudio } = await import("@/lib/heygen-actions.server");
    return runHeygenStudio(data);
  });

/** Validates credits and entitlements, reserves the cost, then starts the render. */
export const heygenStart = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => startInput.parse(data))
  .handler(async ({ data }) => {
    const { runHeygenStart } = await import("@/lib/heygen-actions.server");
    return runHeygenStart(data);
  });

/** Poll: settles the bill on the real duration and stores the finished MP4. */
export const heygenCheck = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.extend({ jobId: z.string().trim().min(6).max(80) }).parse(data))
  .handler(async ({ data }) => {
    const { runHeygenCheck } = await import("@/lib/heygen-actions.server");
    return runHeygenCheck(data);
  });

/* ------------------------------- admin only ------------------------------- */

const adminSaveInput = auth.extend({
  rates: z.record(quality, z.number().min(0.1).max(500)).optional(),
  types: z
    .array(
      z.object({
        id: z.string().trim().min(2).max(40),
        active: z.boolean().optional(),
        maxSeconds: z.number().min(4).max(300).optional(),
        providerUsdPerMinute: z.number().min(0).max(1000).nullable().optional(),
        providerUsdPerMinute4k: z.number().min(0).max(1000).nullable().optional(),
        entitlement: z.string().trim().max(60).nullable().optional(),
      }),
    )
    .max(20)
    .optional(),
  enabled: z.boolean().optional(),
});

export const heygenAdminState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Forbidden: administrator access required");
    const { runHeygenAdminState } = await import("@/lib/heygen-actions.server");
    return runHeygenAdminState();
  });

export const heygenAdminSave = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => adminSaveInput.parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const user = await verifyIdToken(data.idToken);
    if (!user.isAdmin) throw new Error("Forbidden: administrator access required");
    const { saveHeygenSettings } = await import("@/lib/heygen.server");
    return saveHeygenSettings(
      {
        ...(data.rates ? { rates: data.rates } : {}),
        ...(data.types ? { types: data.types as never } : {}),
        ...(typeof data.enabled === "boolean" ? { enabled: data.enabled } : {}),
      },
      { uid: user.uid, email: user.email },
    );
  });
