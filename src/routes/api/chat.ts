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

          // 1. Determine Tier (Local logic to avoid shared router fallback)
          const tier = classifyRoutingTier({
            text: routingText,
            deep: deep === true,
            hasFile: hasAttachments,
            history: uiMessages.slice(-5).map(m => (m as any).content || "").join("\n"),
          });

          // 2. Get Isolated Model
          const { model, modelId: MODEL_ID } = getMainChatModel(tier);
          
          console.log("[chat] (Isolated) Routing to:", { modelId: MODEL_ID, tier });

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
              model: model as any,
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
            
            const response = result.toTextStreamResponse();
            response.headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
            response.headers.set('X-Content-Type-Options', 'nosniff');
            return response;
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
