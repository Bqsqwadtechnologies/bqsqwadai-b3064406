import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { runAssistant } from "@/lib/assistant.server";

export const streamLiveResponse = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    idToken: z.string().min(1).max(5000),
    text: z.string().min(1).max(8000),
    history: z.array(z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string().max(8000)
    })).max(40),
    settings: z.object({
      style: z.enum(["concise", "balanced", "detailed"]),
      language: z.string().max(40)
    }),
    requestId: z.string().max(120).optional()
  }).parse(data))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    try { await verifyIdToken(data.idToken); } catch { throw new Error("SIGN_IN_REQUIRED"); }
    const systemPrompt = `You are BQ Sqwad AI Live, a multimodal real-time assistant. 
    Response Style: ${data.settings.style}. 
    Target Language: ${data.settings.language}.
    Stick strictly to ${data.settings.language === "auto" ? "the user's detected language" : data.settings.language}.
    Keep responses natural for speech. Avoid complex markdown.`;

    const result = await runAssistant({
      feature: "live-mode",
      system: systemPrompt,
      routingText: data.text,
      requestId: data.requestId,
      messages: [
        ...data.history.map(m => ({ role: m.role, content: m.content })),
        { role: "user", content: data.text }
      ],
      analytics: true
    });

    return { text: result.text };
  });
