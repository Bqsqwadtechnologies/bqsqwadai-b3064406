import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import {
  BQ_SYSTEM_PROMPT,
} from "@/lib/ai-gateway.server";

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
        try {
          const body = (await request.json()) as ChatRequestBody;
          const {
            messages,
            idToken,
            chatId,
            deep,
            requestId: clientRequestId,
            attachments,
          } = body;

          console.log("[chat] Request received:", { chatId, messagesCount: Array.isArray(messages) ? messages.length : 0 });

          if (!Array.isArray(messages)) return new Response("Messages are required", { status: 400 });

          const { selectAssistant, clampAssistantInput } = await import("@/lib/assistant.server");
          const uiMessages = messages as UIMessage[];
          const routingProbe = [...uiMessages].reverse().find((m) => m.role === "user");
          const rawText = (routingProbe?.parts ?? [])
              .map((part) => (part.type === "text" ? (part as any).text : ""))
              .join(" ")
              .trim();
          
          let routingText = clampAssistantInput(rawText);
          const hasAttachments = (routingProbe?.parts.some((p: any) => p.type === "file") || (Array.isArray(attachments) && attachments.length > 0)) ?? false;

          // Fast-path: Skip heavy orchestration for simple, short text messages.
          const isSimpleText = !deep && !hasAttachments && routingText.length < 120 && !/\b(research|calculate|create|draw|generate|plan)\b/i.test(routingText);

          let orchestrationPlanTier: import("@/lib/ai-models.server").RoutingTier = "normal";
          if (!isSimpleText) {
            const { planOrchestration } = await import("@/lib/orchestrator.server");
            const plan = await planOrchestration({
              text: routingText,
              hasFile: hasAttachments,
              deep: deep === true,
            });
            orchestrationPlanTier = plan.tier;
          }

          const selection = await selectAssistant({
            text: routingText,
            deep: orchestrationPlanTier === "research" || deep === true,
            hasFile: hasAttachments,
            tier: orchestrationPlanTier,
          });

          if (selection.chain.length === 0) {
            console.error("[chat] No assistant chain available");
            return new Response("AI services unavailable. Please check your API keys.", { status: 503 });
          }
          
          const resolved = selection.chain[0];
          const MODEL_ID = resolved.modelId;
          console.log("[chat] Routing to:", { provider: resolved.provider, modelId: MODEL_ID });

          let uid = "GUEST";
          let isAdmin = false;

          if (typeof idToken === "string" && idToken.length > 20) {
            try {
              const { verifyIdToken } = await import("@/lib/firebase-admin.server");
              const user = await verifyIdToken(idToken);
              uid = user.uid;
              isAdmin = !!user.isAdmin;
              
              const { ensureChatProfile } = await import("@/lib/chat.server");
              void ensureChatProfile(idToken).catch(e => console.error("[chat] profile sync failed", e));
            } catch (e) {
              console.warn("[chat] auth verification failed, falling back to guest", e);
            }
          }

          const { estimateChatCost, reserveChatCredits, settleChatReservation } = await import("@/lib/credits.server");
          
          let reservationId: string | null = null;
          if (uid !== "GUEST" && !isAdmin) {
            const costResult = await estimateChatCost({ inputTokens: routingText.length / 4, modelId: MODEL_ID });
            const reservation = await reserveChatCredits({ 
              uid, 
              estimatedCost: costResult.credits, 
              requestId: (clientRequestId as string) || `req_${Date.now()}` 
            });
            
            if (!reservation.reservationId) {
              console.warn("[chat] Insufficient credits for user", uid);
              return new Response("Insufficient credits", { status: 402 });
            }
            reservationId = reservation.reservationId;
          }

          const modelMessages = await convertToModelMessages(trimHistory(uiMessages));
          
          try {
            console.log("[chat] Starting streamText with model:", MODEL_ID);
            const result = streamText({
              model: resolved.model as any,
              system: BQ_SYSTEM_PROMPT,
              messages: modelMessages,
              maxRetries: 3,
              onFinish: async (res) => {
                console.log("[chat] Stream finished. Model:", MODEL_ID, "Usage:", res.usage);
                try {
                  const finishTasks = async () => {
                    try {
                      if (reservationId) {
                        await settleChatReservation(reservationId, 0, {
                          inputTokens: res.usage?.inputTokens ?? 0,
                          outputTokens: res.usage?.outputTokens ?? 0,
                          model: MODEL_ID,
                          requestId: (clientRequestId as string) || reservationId,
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
                      console.error("[chat] finishTasks inner failure", e);
                    }
                  };
                  void finishTasks();
                } catch (e) {
                  console.error("[chat] onFinish top-level failure", e);
                }
              }
            });
            
            // Explicitly pipe the response to ensure headers and streaming work correctly
            const streamResponse = result.toTextStreamResponse();
            
            // Add Cache-Control zero to prevent Service Worker or CDNs from caching AI replies
            streamResponse.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
            streamResponse.headers.set('Content-Type', 'text/plain; charset=utf-8');
            streamResponse.headers.set('X-Content-Type-Options', 'nosniff');
            
            console.log("[chat] Returning TextStreamResponse");
            return streamResponse;
          } catch (streamErr) {
            console.error("[chat] streamText start failure:", streamErr);
            if (reservationId) {
              const { releaseChatReservation } = await import("@/lib/credits.server");
              await releaseChatReservation(reservationId).catch(e => console.error("[chat] release failed", e));
            }
            throw streamErr;
          }
        } catch (err) {
          console.error("[chat] endpoint failure", err);
          const errorMessage = err instanceof Error ? err.message : "Something went wrong. Please try again.";
          return new Response(errorMessage, { status: 500 });
        }
      }
    }
  }
});
