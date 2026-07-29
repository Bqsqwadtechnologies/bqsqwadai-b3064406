import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { BQ_SYSTEM_PROMPT, createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";

type ChatRequestBody = {
  messages?: unknown;
  aiAge?: unknown;
  idToken?: unknown;
  chatId?: unknown;
  userName?: unknown;
};

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages, aiAge, idToken, chatId, userName } =
          (await request.json()) as ChatRequestBody;
        if (!Array.isArray(messages)) {
          return new Response("Messages are required", { status: 400 });
        }

        const key = process.env.LOVABLE_API_KEY;
        if (!key) {
          return new Response("AI is not configured", { status: 500 });
        }

        // Persist conversations for signed-in users (best effort, never blocks the stream).
        let uid: string | null = null;
        if (typeof idToken === "string" && idToken.length > 0) {
          try {
            const { requireUid } = await import("@/lib/chat.server");
            uid = await requireUid(idToken);
          } catch {
            return new Response("Your session expired. Please sign in again.", { status: 401 });
          }
        }

        const gateway = createLovableAiGatewayProvider(key);
        const context: string[] = [];
        if (typeof aiAge === "string" && aiAge.length > 0) {
          context.push(`AI age context: today you are ${aiAge}.`);
        }
        if (typeof userName === "string" && userName.trim().length > 0) {
          context.push(
            `The user's name is ${userName.trim()}. Use it naturally, not in every message.`,
          );
        }
        const system = context.length
          ? `${BQ_SYSTEM_PROMPT}\n\n${context.join("\n")}`
          : BQ_SYSTEM_PROMPT;

        let result: ReturnType<typeof streamText>;
        try {
          result = streamText({
            model: gateway("google/gemini-3.6-flash"),
            system,
            messages: await convertToModelMessages(messages as UIMessage[]),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "The AI could not respond.";
          return new Response(message, { status: 502 });
        }

        return result.toUIMessageStreamResponse({
          originalMessages: messages as UIMessage[],
          onFinish: async ({ messages: finalMessages }) => {
            if (!uid || typeof chatId !== "string" || !chatId) return;
            try {
              const { writeChat } = await import("@/lib/chat.server");
              await writeChat(uid, chatId, finalMessages as unknown[]);
            } catch (error) {
              console.error("Failed to save conversation", error);
            }
          },
          onError: (error) =>
            error instanceof Error ? error.message : "The AI could not respond. Please try again.",
        });
      },
    },
  },
});
