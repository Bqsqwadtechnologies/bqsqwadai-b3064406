import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, stepCountIs, streamText, tool, type UIMessage } from "ai";
import { z } from "zod";
import { BQ_SYSTEM_PROMPT, resolveChatModel } from "@/lib/ai-gateway.server";

type ChatRequestBody = {
  messages?: unknown;
  aiAge?: unknown;
  idToken?: unknown;
  chatId?: unknown;
  userName?: unknown;
  webSearch?: unknown;
};

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages, aiAge, idToken, chatId, userName, webSearch } =
          (await request.json()) as ChatRequestBody;
        if (!Array.isArray(messages)) {
          return new Response("Messages are required", { status: 400 });
        }
        const searchEnabled = webSearch === true;

        const resolved = resolveChatModel();
        if (!resolved) {
          return new Response(
            "AI is not configured: the Gemini API key is missing on the server.",
            { status: 500 },
          );
        }
        const MODEL_ID = resolved.modelId;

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

        const context: string[] = [];
        if (typeof aiAge === "string" && aiAge.length > 0) {
          context.push(`AI age context: today you are ${aiAge}.`);
        }
        if (typeof userName === "string" && userName.trim().length > 0) {
          context.push(
            `The user's name is ${userName.trim()}. Use it naturally, not in every message.`,
          );
        }
        if (searchEnabled) {
          context.push(
            [
              "WEB SEARCH MODE IS ON. For anything that could be recent, factual, local or time-sensitive,",
              "call the webSearch tool before answering. Base the answer on the returned results,",
              "start the reply with the line '🌐 Answered using live web search' and cite the sources",
              "inline as markdown links. If the tool returns nothing useful, say so plainly and",
              "start the reply with '🧠 Answered from AI knowledge (no useful web results)'.",
            ].join(" "),
          );
        } else {
          context.push(
            "Web search mode is OFF. Answer from your own knowledge, and if the question needs up-to-date information, say the user can turn on web search in the chat box.",
          );
        }
        // Admin-curated persona, rules and knowledge base (AI Training Center).
        const { trainingPrompt } = await import("@/lib/training.server");
        const training = await trainingPrompt();
        const system =
          (context.length ? `${BQ_SYSTEM_PROMPT}\n\n${context.join("\n")}` : BQ_SYSTEM_PROMPT) +
          training;

        const searchTools = {
          webSearch: tool({
            description:
              "Search the live web and return ranked results with titles, URLs and snippets.",
            inputSchema: z.object({
              query: z.string().min(2).describe("The search query"),
            }),
            execute: async ({ query }: { query: string }) => {
              const { searchWeb } = await import("@/lib/search.server");
              try {
                const { results, provider, limited } = await searchWeb(query, 5);
                return { query, results, provider, limited };
              } catch (error) {
                return {
                  query,
                  results: [],
                  provider: "unavailable",
                  limited: true,
                  error: error instanceof Error ? error.message : "Search failed",
                };
              }
            },
          }),
        };

        let result: ReturnType<typeof streamText<typeof searchTools>>;
        try {
          result = streamText({
            model: resolved.model,
            system,
            messages: await convertToModelMessages(messages as UIMessage[]),
            stopWhen: stepCountIs(6),
            tools: searchEnabled ? searchTools : ({} as typeof searchTools),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "The AI could not respond.";
          void import("@/lib/analytics.server").then(({ logError }) =>
            logError({ uid, source: "api/chat", message }),
          );
          return new Response(message, { status: 502 });
        }

        return result.toUIMessageStreamResponse({
          originalMessages: messages as UIMessage[],
          onFinish: async ({ messages: finalMessages }) => {
            try {
              const usage = await result.usage;
              const { logUsage } = await import("@/lib/analytics.server");
              await logUsage({
                uid,
                feature: "chat",
                model: MODEL_ID,
                inputTokens: usage?.inputTokens ?? 0,
                outputTokens: usage?.outputTokens ?? 0,
                webSearch: searchEnabled,
              });
            } catch (error) {
              console.error("Failed to log usage", error);
            }
            if (!uid || typeof chatId !== "string" || !chatId) return;
            try {
              const { writeChat } = await import("@/lib/chat.server");
              await writeChat(uid, chatId, finalMessages as unknown[]);
            } catch (error) {
              console.error("Failed to save conversation", error);
            }
          },
          onError: (error) => {
            const raw =
              error instanceof Error
                ? error.message
                : "The AI could not respond. Please try again.";
            const lower = raw.toLowerCase();
            const message = lower.includes("429")
              ? "Gemini is rate limited or out of quota right now. Please try again in a moment."
              : lower.includes("401") || lower.includes("403") || lower.includes("api key")
                ? "The Gemini API key was rejected. Please check the key in your settings."
                : raw;
            void import("@/lib/analytics.server").then(({ logError }) =>
              logError({ uid, source: "api/chat:stream", message }),
            );
            return message;
          },
        });
      },
    },
  },
});
