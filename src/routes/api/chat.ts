import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, stepCountIs, tool, type UIMessage } from "ai";
import { z } from "zod";
import { BQ_SYSTEM_PROMPT } from "@/lib/ai-gateway.server";
import { createTraceContext, logTrace, logError } from "@/lib/tracing.server";


type ChatRequestBody = {
  messages?: unknown;
  idToken?: unknown;
  chatId?: unknown;
  userName?: unknown;
  persona?: unknown;
  deep?: unknown;
  idempotencyKey?: unknown;
  requestId?: unknown;
  attachments?: Array<{ name: string; contentType: string; url: string }>;
};

const HISTORY_TURNS = 24;

function trimHistory(messages: UIMessage[]): UIMessage[] {
  if (messages.length <= HISTORY_TURNS) return messages;
  const recent = messages.slice(-HISTORY_TURNS);
  while (recent.length > 1 && recent[0]?.role !== "user") recent.shift();
  return recent;
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => ({}))) as ChatRequestBody;
        const ctx = createTraceContext(
          (body.requestId as string) || request.headers.get("x-request-id") || undefined,
          (body.chatId as string) || undefined
        );

        try {
          const {
            messages,
            idToken,
            chatId,
            deep,
            attachments,
          } = body;

          logTrace(ctx, "Chat request received", { messagesCount: Array.isArray(messages) ? messages.length : 0 });

          if (!Array.isArray(messages)) {
            return new Response("Messages are required", { status: 400 });
          }

          const { clampAssistantInput } = await import("@/lib/assistant.server");
          const { getMainChatModel } = await import("@/lib/main-chat.server");
          const { classifyRoutingTier } = await import("@/lib/ai-models.server");

          const uiMessages = messages as UIMessage[];
          const routingProbe = [...uiMessages].reverse().find((m) => m.role === "user");
          const rawText = (routingProbe?.parts ?? [])
              .map((part) => (part.type === "text" ? (part as any).text : ""))
              .join(" ")
              .trim();
          
          let routingText = clampAssistantInput(rawText);
          const hasAttachments = (routingProbe?.parts.some((p: any) => p.type === "file") || (Array.isArray(attachments) && attachments.length > 0)) ?? false;

          const tier = classifyRoutingTier({
            text: routingText,
            deep: deep === true,
            hasFile: hasAttachments,
            history: uiMessages.slice(-5).map(m => (m as any).content || "").join("\n"),
          });

          // 2. Get Isolated Model
          const { model, modelId: MODEL_ID } = getMainChatModel(tier);
          logTrace(ctx, "Routing to model", { modelId: MODEL_ID, tier });

          let uid = "GUEST";
          let isAdmin = false;

          if (typeof idToken === "string" && idToken.length > 20) {
            try {
              const { verifyIdToken } = await import("@/lib/firebase-admin.server");
              const user = await verifyIdToken(idToken);
              uid = user.uid;
              isAdmin = !!user.isAdmin;
              ctx.uid = uid;
              
              const { ensureChatProfile } = await import("@/lib/chat.server");
              void ensureChatProfile(idToken).catch(e => logError(ctx, "Profile sync failed", e));
            } catch (e) {
              logTrace(ctx, "Auth verification failed, using guest session", { error: e instanceof Error ? e.message : String(e) });
            }
          }

          const { estimateChatCost, reserveChatCredits, settleChatReservation } = await import("@/lib/credits.server");
          
          let reservationId: string | null = null;
          if (uid !== "GUEST" && !isAdmin) {
            const costResult = await estimateChatCost({ inputTokens: routingText.length / 4, modelId: MODEL_ID });
            const reservation = await reserveChatCredits({ 
              uid, 
              estimatedCost: costResult.credits, 
              requestId: ctx.requestId
            });
            
            if (!reservation.reservationId) {
              logTrace(ctx, "Insufficient credits", { uid });
              return new Response("Insufficient credits", { status: 402 });
            }
            reservationId = reservation.reservationId;
          }

          const modelMessages = await convertToModelMessages(trimHistory(uiMessages));

          // Real web search tool (Brave Search API server-side; key never leaves the server).
          const webSearch = tool({
            description:
              "Search the live web. Use ONLY when the answer needs current, recent or verifiable information (news, prices, events, dates). Always cite the returned source URLs.",
            inputSchema: z.object({
              query: z.string().describe("Focused search query"),
            }),
            execute: async ({ query }) => {
              try {
                const { searchWeb } = await import("@/lib/search.server");
                const res = await searchWeb(query, 5);
                logTrace(ctx, "web_search executed", {
                  provider: res.provider,
                  count: res.results.length,
                  limited: res.limited,
                });
                return {
                  provider: res.provider,
                  limited: res.limited,
                  results: res.results,
                };
              } catch (e) {
                logError(ctx, "web_search failed", e);
                return { error: "Web search is temporarily unavailable.", results: [] };
              }
            },
          });

          try {
            logTrace(ctx, "Starting streamText", { modelId: MODEL_ID });
            const result = streamText({
              model: model as any,
              system: `${BQ_SYSTEM_PROMPT}

WEB SEARCH: You have a real tool called web_search. Call it whenever the user asks for current, recent, or verifiable facts (news, prices, scores, events, "search the web"). Never claim you searched unless the tool actually returned results. When you use it, list the source links you used. If it returns an error or no results, say so plainly.`,
              messages: modelMessages,
              tools: { web_search: webSearch },
              stopWhen: stepCountIs(6),
              maxRetries: 3,

              onFinish: async (res) => {
                logTrace(ctx, "Stream finished", { modelId: MODEL_ID, usage: res.usage });
                try {
                  const finishTasks = async () => {
                    try {
                      if (reservationId) {
                        await settleChatReservation(reservationId, 0, {
                          inputTokens: res.usage?.inputTokens ?? 0,
                          outputTokens: res.usage?.outputTokens ?? 0,
                          model: MODEL_ID,
                          requestId: ctx.requestId,
                          status: "completed"
                        });
                      }
                      
                      if (uid !== "GUEST") {
                        const { writeChat } = await import("@/lib/chat.server");
                        await writeChat(uid, (chatId as string) || "default", [
                          ...uiMessages, 
                          { 
                            role: "assistant", 
                            content: res.text, 
                            parts: [{ type: "text", text: res.text }] 
                          } as any
                        ]);
                      }
                    } catch (e) {
                      logError(ctx, "Post-stream tasks failed", e);
                    }
                  };
                  void finishTasks();
                } catch (e) {
                  logError(ctx, "onFinish handler failed", e);
                }
              }
            });
            
            // The chat UI uses the AI SDK UI-message transport, so the reply must
            // be sent as a UI message stream (a plain text stream is silently
            // dropped by the client, which is what killed every "Thinking" turn).
            const response = result.toUIMessageStreamResponse({
              originalMessages: uiMessages,
              onError: (error) => {
                logError(ctx, "UI stream error", error);
                return error instanceof Error
                  ? error.message
                  : "Something went wrong. Please try again.";
              },
            });
            response.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
            response.headers.set('X-Content-Type-Options', 'nosniff');
            response.headers.set('X-Request-Id', ctx.requestId);
            return response;
          } catch (streamErr) {
            logError(ctx, "streamText initiation failed", streamErr);
            if (reservationId) {
              const { releaseChatReservation } = await import("@/lib/credits.server");
              await releaseChatReservation(reservationId).catch(e => logError(ctx, "Release credits failed", e));
            }
            throw streamErr;
          }
        } catch (err) {
          logError(ctx, "Endpoint top-level failure", err);
          const status = (err as any)?.status || 500;
          const errorMessage = err instanceof Error ? err.message : "Something went wrong. Please try again.";
          return new Response(errorMessage, { status });
        }
      }
    }
  }
});
