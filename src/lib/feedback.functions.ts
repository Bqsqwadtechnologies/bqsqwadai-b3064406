import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenInput = z.object({ idToken: z.string().min(20) });

export const getMyMessageFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => 
    tokenInput.extend({ messageId: z.string().min(1) }).parse(input)
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const feedback = await import("./feedback.server");
    const user = await admin.verifyIdToken(data.idToken);
    return feedback.getMessageFeedback(user.uid, data.messageId);
  });

export const saveMyMessageFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput.extend({
      chatId: z.string().min(1),
      messageId: z.string().min(1),
      type: z.enum(["like", "dislike"]).nullable(),
      reason: z.string().max(500).optional(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const feedback = await import("./feedback.server");
    const user = await admin.verifyIdToken(data.idToken);
    const { idToken, ...rest } = data;
    await feedback.saveMessageFeedback(user.uid, { ...rest, email: user.email ?? "" });
    return { ok: true };
  });
