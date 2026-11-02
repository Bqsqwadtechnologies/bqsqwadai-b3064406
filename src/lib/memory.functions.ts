/**
 * Organized Memory server functions. Thin wrappers: verify the Firebase ID
 * token, then act only on the caller's own memory rows.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenInput = z.object({ idToken: z.string().min(20) });

export const listMemories = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const memory = await import("./memory.server");
    const user = await admin.verifyIdToken(data.idToken);
    const profile = await admin.adminGetDoc(`users/${user.uid}`);
    return {
      enabled: profile?.memoryEnabled === true,
      entries: await memory.listMemories(user.uid),
    };
  });

export const saveMemory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput
      .extend({
        id: z.string().min(1).max(80).optional(),
        category: z.string().max(40).optional(),
        key: z.string().min(1).max(120),
        value: z.string().min(1).max(1000),
        pinned: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const memory = await import("./memory.server");
    const { idToken, ...rest } = data;
    const user = await admin.verifyIdToken(idToken);
    const profile = await admin.adminGetDoc(`users/${user.uid}`);
    if (profile?.memoryEnabled !== true) {
      throw new Error("Turn on Assistant Memory in Settings before adding or editing memories.");
    }
    return memory.saveMemory(user.uid, { ...rest, source: "user" });
  });

export const deleteMemory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput.extend({ id: z.string().min(1).max(80) }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const memory = await import("./memory.server");
    const user = await admin.verifyIdToken(data.idToken);
    await memory.deleteMemory(user.uid, data.id);
    return { ok: true };
  });

export const clearMemories = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const memory = await import("./memory.server");
    const user = await admin.verifyIdToken(data.idToken);
    return { removed: await memory.clearMemories(user.uid) };
  });
