import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { runAssistant } from "@/lib/assistant.server";
import { getAuth } from "@clevercloud/react-auth"; // Adjusting based on common patterns if needed, but let's check actual auth helpers first

export const streamLiveResponse = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    text: z.string(),
    history: z.array(z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string()
    })),
    settings: z.object({
      style: z.enum(["concise", "balanced", "detailed"]),
      language: z.string()
    })
  }).parse(data))
  .handler(async ({ data, request }) => {
    // In TanStack Start, we use the helper to get the session/user
    // For now, using runAssistant which handles the heavy lifting
    const systemPrompt = `You are BQ Sqwad AI Live, a multimodal real-time assistant. 
    Response Style: ${data.settings.style}. 
    Target Language: ${data.settings.language}.
    Keep responses natural for speech. Avoid complex markdown.`;

    const result = await runAssistant({
      feature: "live-mode",
      system: systemPrompt,
      routingText: data.text,
      messages: [
        ...data.history.map(m => ({ role: m.role, content: m.content })),
        { role: "user", content: data.text }
      ],
      analytics: true
    });

    return { text: result.text };
  });
