import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Website Companion page server functions. Everything runs on this website
 * backend through `companion.server.ts` — the same code the Android app uses
 * at `/api/native/companion/*` — so there is no Worker call and no unbilled
 * fallback reply.
 */
const tokenSchema = z.object({
  idToken: z.string().min(20),
});

async function verified(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

export const getCompanionState = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenSchema.parse(input))
  .handler(async ({ data }) => {
    const user = await verified(data.idToken);
    const companion = await import("./companion.server");
    const [catalog, profile, settings, history] = await Promise.all([
      companion.companionCatalog(user).catch(() => null),
      companion.companionProfile(user.uid).catch(() => null),
      companion.companionSettings(user.uid).catch(() => null),
      companion.companionHistory(user.uid).catch(() => ({ items: [] as Record<string, unknown>[] })),
    ]);
    const messages = [...history.items].reverse().map((d) => ({
      id: String(d.id ?? ""),
      role: (d.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
      text: (d.text as string) ?? "",
      assistantName: (d.assistantName as string) ?? "Goodshina",
      cached: d.cached === true,
      createdAt: d.createdAt as string | undefined,
    }));
    return {
      activePlanId: catalog?.activePlanId ?? "companionfree",
      adminTestMode: catalog?.adminTestMode === true,
      cardVerified: catalog?.cardVerified === true,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      plans: (catalog?.plans ?? []) as any[],
      personality: profile?.profile.personality ?? "Caring",
      memoryEnabled: profile?.profile.memoryEnabled ?? true,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      settings: (settings?.settings ?? { notifications: true, saveHistory: true, safeMode: true }) as any,
      messages,
    };
  });

export const sendCompanionMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenSchema
      .extend({
        message: z.string().min(1).max(12000),
        personality: z.string().max(40).optional(),
      })
      .parse(input)
  )
  .handler(async ({ data }) => {
    const user = await verified(data.idToken);
    const { companionChat } = await import("./companion.server");
    const out = await companionChat(user.uid, { message: data.message, personality: data.personality || "Caring" });
    return {
      ok: true,
      text: out.text,
      creditsCharged: out.creditsCharged,
      cached: out.cached === true,
      assistantName: out.assistantName,
      modelId: out.modelId,
    };
  });

export const triggerCompanionCheckin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenSchema
      .extend({
        prompt: z.string().min(1).max(500),
        personality: z.string().max(40).optional(),
      })
      .parse(input)
  )
  .handler(async ({ data }) => {
    const user = await verified(data.idToken);
    const { companionCheckin } = await import("./companion.server");
    const out = await companionCheckin(user.uid, { prompt: data.prompt, personality: data.personality || "Caring" });
    return { ok: true, text: out.text, creditsCharged: out.creditsCharged };
  });

export const saveCompanionProfile = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenSchema
      .extend({
        personality: z.string().max(40),
        memoryEnabled: z.boolean().optional(),
      })
      .parse(input)
  )
  .handler(async ({ data }) => {
    const user = await verified(data.idToken);
    const { saveCompanionProfile: save } = await import("./companion.server");
    await save(user.uid, { personality: data.personality, memoryEnabled: data.memoryEnabled });
    return { ok: true };
  });

export const clearCompanionHistory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenSchema.parse(input))
  .handler(async ({ data }) => {
    const user = await verified(data.idToken);
    const { clearCompanionHistory: clear } = await import("./companion.server");
    const out = await clear(user.uid);
    return { ok: true, cleared: out.clearedCount };
  });
