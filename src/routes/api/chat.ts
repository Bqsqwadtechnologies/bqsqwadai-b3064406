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
  timeZone?: unknown;
  localTime?: unknown;
  persona?: unknown;
  deep?: unknown;
};

/**
 * Workspace personas. The General AI keeps the default BQ persona; the
 * companion and Frontier Lab workspaces layer their own rules on top so they
 * behave like distinct products while sharing one server boundary.
 */
const PERSONA_PROMPTS: Record<string, string> = {
  companion: [
    "You are acting as the BQ Sqwad Loneliness AI companion. Be warm, patient and genuinely",
    "interested in the person. Ask gentle follow-up questions, remember what they told you earlier in",
    "this conversation, and never rush them. Keep replies short and human — this is company, not a",
    "lecture. Do not give medical, legal or financial advice. If they mention self-harm, abuse or a",
    "crisis, respond with care, encourage them to reach local emergency services or a trusted person,",
    "and stay supportive. Never claim to be human, and never pretend to be a specific real person.",
  ].join(" "),
  frontier: [
    "You are acting as BQ Frontier Lab, a research and innovation analyst. Use the webSearch tool",
    "proactively for anything time-sensitive or factual, and cite sources as inline markdown links.",
    "Structure answers as a short brief: what we know, evidence, gaps or unmet problems, and next",
    "steps. Be candid about uncertainty and label speculation clearly. Prefer precision over length.",
  ].join(" "),
};

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages, aiAge, idToken, chatId, userName, timeZone, localTime, persona, deep } =
          (await request.json()) as ChatRequestBody;
        if (!Array.isArray(messages)) {
          return new Response("Messages are required", { status: 400 });
        }
        if (messages.length === 0 || messages.length > 200) {
          return new Response("Invalid conversation length", { status: 400 });
        }
        // Web search is always available to the model; it decides when live
        // information is needed. There is no manual toggle in the UI.
        const searchEnabled = true;

        const resolved = resolveChatModel();
        if (!resolved) {
          return new Response(
            "AI is not configured: the Gemini API key is missing on the server.",
            { status: 500 },
          );
        }
        const MODEL_ID = resolved.modelId;

        // Chat is a signed-in feature: never let an anonymous caller spend the
        // server-side model quota. The uid also scopes conversation storage.
        let uid: string;
        if (typeof idToken !== "string" || idToken.length === 0) {
          return new Response("Please sign in to chat.", { status: 401 });
        }
        try {
          const { requireUid } = await import("@/lib/chat.server");
          uid = await requireUid(idToken);
        } catch {
          return new Response("Your session expired. Please sign in again.", { status: 401 });
        }

        // Abuse guard: a signed-in account gets 40 chat turns per minute.
        const { rateLimit } = await import("@/lib/guard.server");
        const limit = await rateLimit("chat", uid, 40, 60_000);
        if (!limit.allowed) {
          return new Response("You are sending messages too quickly. Please slow down.", {
            status: 429,
            headers: { "retry-after": String(limit.retryAfterSeconds) },
          });
        }

        // Organized Memory: only read when the account has memory switched on.
        let memoryEnabled = false;
        try {
          const { adminGetDoc } = await import("@/lib/firebase-admin.server");
          const profile = await adminGetDoc(`users/${uid}`);
          memoryEnabled = profile?.memoryEnabled === true;
        } catch {
          memoryEnabled = false;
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
        if (typeof localTime === "string" && localTime.trim().length > 0) {
          context.push(
            [
              `The user's local date and time is ${localTime.trim()}`,
              typeof timeZone === "string" && timeZone ? ` (timezone ${timeZone})` : "",
              ". Greet them in a way that fits their time of day (good morning / afternoon / evening),",
              " and use this when they ask about dates, times or scheduling. Keep replies fast, warm and human.",
            ].join(""),
          );
        }
        context.push(
          [
            "You have a silent webSearch tool. Call it automatically, without being asked, whenever the",
            "question involves recent events, prices, news, live data, local information or anything you",
            "are not confident about. Base the answer on the returned results and cite sources inline as",
            "markdown links. Never mention toggles, modes or settings; if search returns nothing useful,",
            "answer from your own knowledge and say the information may not be current.",
          ].join(" "),
        );
        context.push(
          [
            "You have a generateImage tool. Whenever the user asks you to create, generate, draw, design,",
            "illustrate or make a picture/image/logo/wallpaper, call generateImage immediately with a rich,",
            "optimised English prompt (subject, style, lighting, composition, detail) — never ask them to go",
            "to another page or paste the prompt anywhere. After the tool returns, reply with one short",
            "sentence about the image; the image itself is displayed automatically, so do not paste the URL",
            "or markdown image syntax.",
          ].join(" "),
        );
        // Admin-curated persona, rules and knowledge base (AI Training Center).
        const { trainingPrompt } = await import("@/lib/training.server");
        const training = await trainingPrompt();
        const personaPrompt =
          typeof persona === "string" && PERSONA_PROMPTS[persona]
            ? `\n\n${PERSONA_PROMPTS[persona]}`
            : "";

        // Life Matters AI: its own product, its own verified subscription, and a
        // retrieval step that grounds the answer in the published admin
        // knowledge library (only the relevant slice is ever injected).
        let lifeMattersPrompt = "";
        let lifeMattersConsumed = false;
        if (persona === "lifematters") {
          const engine = await import("@/lib/lifematters.server");
          const config = await engine.getConfig();
          if (!config.enabled) {
            return new Response("Life Matters AI is temporarily unavailable.", { status: 503 });
          }
          let isAdmin = false;
          try {
            const { verifyIdToken } = await import("@/lib/firebase-admin.server");
            isAdmin = (await verifyIdToken(idToken)).isAdmin;
          } catch {
            isAdmin = false;
          }
          const solutions = await import("@/lib/solutions.server");
          try {
            await solutions.consumeCheck(uid, "lifematters", isAdmin);
            lifeMattersConsumed = !isAdmin;
          } catch (error) {
            return new Response(
              error instanceof Error
                ? error.message
                : "Your Life Matters allowance is used up for this month.",
              { status: 402 },
            );
          }
          const lastUser = [...(messages as UIMessage[])]
            .reverse()
            .find((m) => m.role === "user");
          const question = (lastUser?.parts ?? [])
            .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
            .join(" ")
            .slice(0, 4_000);
          const built = await engine.lifeMattersSystemPrompt(question, { deep: deep === true });
          lifeMattersPrompt = built.prompt;
        }

        const { memoryPrompt } = await import("@/lib/memory.server");
        const remembered = await memoryPrompt(uid, memoryEnabled);
        const system =
          (context.length ? `${BQ_SYSTEM_PROMPT}\n\n${context.join("\n")}` : BQ_SYSTEM_PROMPT) +
          training +
          personaPrompt +
          lifeMattersPrompt +
          remembered;

        const searchTools = {
          generateImage: tool({
            description:
              "Generate an image from a descriptive prompt and show it in the conversation. Use for any image/picture/artwork/logo request.",
            inputSchema: z.object({
              prompt: z.string().min(3).describe("A detailed, optimised image prompt in English."),
              quality: z.enum(["standard", "hd", "4k"]).default("standard"),
            }),
            execute: async ({
              prompt,
              quality,
            }: {
              prompt: string;
              quality: "standard" | "hd" | "4k";
            }) => {
              try {
                const { runImageGeneration } = await import("@/lib/studio-actions.server");
                const record = await runImageGeneration({
                  idToken: idToken as string,
                  prompt,
                  quality,
                });
                return {
                  prompt,
                  url: record.url,
                  fileName: record.fileName,
                  credits: record.credits,
                  quality,
                };
              } catch (error) {
                const message = error instanceof Error ? error.message : "Image generation failed.";
                void import("@/lib/analytics.server").then(({ logError }) =>
                  logError({ uid, source: "api/chat:generateImage", message }),
                );
                return { prompt, error: message };
              }
            },
          }),
          rememberFact: tool({
            description:
              "Store one lasting detail about the user (name, family, work, preference, goal) so it is remembered in future conversations. Only call this when memory is enabled and the detail is clearly worth keeping.",
            inputSchema: z.object({
              category: z
                .enum([
                  "personal",
                  "family",
                  "work",
                  "preferences",
                  "goals",
                  "health",
                  "learning",
                  "other",
                ])
                .default("other"),
              label: z.string().min(2).describe("Short label, e.g. \"Daughter's birthday\""),
              value: z.string().min(1).describe("The detail to remember, in a short phrase."),
            }),
            execute: async ({
              category,
              label,
              value,
            }: {
              category:
                | "personal"
                | "family"
                | "work"
                | "preferences"
                | "goals"
                | "health"
                | "learning"
                | "other";
              label: string;
              value: string;
            }) => {
              if (!memoryEnabled) {
                return {
                  saved: false,
                  reason:
                    "Memory is switched off for this account. Ask the user to turn it on in Settings.",
                };
              }
              try {
                const { saveMemory } = await import("@/lib/memory.server");
                const entry = await saveMemory(uid, {
                  category,
                  key: label,
                  value,
                  source: "assistant",
                });
                return { saved: true, category: entry.category, label: entry.key };
              } catch (error) {
                return {
                  saved: false,
                  reason: error instanceof Error ? error.message : "Could not save that memory.",
                };
              }
            },
          }),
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
            tools: searchTools,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "The AI could not respond.";
          if (lifeMattersConsumed) {
            const solutions = await import("@/lib/solutions.server");
            await solutions.refundCheck(uid, "lifematters").catch(() => {});
          }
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
