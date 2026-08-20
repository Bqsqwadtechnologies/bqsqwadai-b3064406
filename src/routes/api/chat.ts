import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import {
  BQ_SYSTEM_PROMPT,
} from "@/lib/ai-gateway.server";
import {
  estimateChatCost,
  reserveChatCredits,
  settleChatReservation,
} from "@/lib/credits.server";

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

          if (!Array.isArray(messages)) return new Response("Messages are required", { status: 400 });

          const { selectAssistant, clampAssistantInput } = await import("@/lib/assistant.server");
          const uiMessages = messages as UIMessage[];
          const routingProbe = [...uiMessages].reverse().find((m) => m.role === "user");
          const rawText = (routingProbe?.parts ?? [])
              .map((part) => (part.type === "text" ? (part as any).text : ""))
              .join(" ")
              .trim();
          
          let routingText = clampAssistantInput(rawText);

          const { planOrchestration } = await import("@/lib/orchestrator.server");
          const hasAttachments = (routingProbe?.parts.some((p: any) => p.type === "file") || (Array.isArray(attachments) && attachments.length > 0)) ?? false;
          
          const orchestrationPlan = await planOrchestration({
            text: routingText,
            hasFile: hasAttachments,
            deep: deep === true,
          });

          const selection = await selectAssistant({
            text: routingText,
            deep: orchestrationPlan.tier === "research" || deep === true,
            hasFile: hasAttachments,
            tier: orchestrationPlan.tier,
          });

          if (selection.chain.length === 0) return new Response("AI services unavailable", { status: 503 });
          const resolved = selection.chain[0];
          const MODEL_ID = resolved.modelId;

          if (typeof idToken !== "string" || idToken.length === 0) return new Response("Please sign in", { status: 401 });
          
          let uid: string;
          try {
            const { requireUid, ensureChatProfile } = await import("@/lib/chat.server");
            uid = await requireUid(idToken);
            void ensureChatProfile(idToken).catch(e => console.error("[chat] profile sync failed", e));
          } catch (e) {
            console.error("[chat] auth verification failed", e);
            return new Response("Session expired", { status: 401 });
          }

          const costResult = await estimateChatCost({ inputTokens: routingText.length / 4, modelId: MODEL_ID });
          const reservation = await reserveChatCredits({ 
            uid, 
            estimatedCost: costResult.credits, 
            requestId: (clientRequestId as string) || `req_${Date.now()}` 
          });
          
          if (!reservation.reservationId) return new Response("Insufficient credits", { status: 402 });

          const modelMessages = await convertToModelMessages(trimHistory(uiMessages));
          const result = streamText({
            model: resolved.model as any,
            system: BQ_SYSTEM_PROMPT,
            messages: modelMessages,
            onFinish: async (res) => {
              try {
                const finishTasks = async () => {
                  try {
                    await settleChatReservation(reservation.reservationId, 0, {
                      inputTokens: res.usage?.inputTokens ?? 0,
                      outputTokens: res.usage?.outputTokens ?? 0,
                      model: MODEL_ID,
                      requestId: (clientRequestId as string) || reservation.reservationId,
                      status: "completed"
                    });
                    
                    const { writeChat } = await import("@/lib/chat.server");
                    await writeChat(uid, (chatId as string) || "default", [
                      ...uiMessages, 
                      { 
                        role: "assistant", 
                        content: res.text, 
                        parts: [{ type: "text", text: res.text }] 
                      } as any
                    ]);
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
          
          const streamResponse = result.toTextStreamResponse();
          // Vercel AI SDK toTextStreamResponse might not set content-type correctly for some clients
          // or have specific behavior in workerd. We ensure it's treated as a stream.
          return new Response(streamResponse.body, {
            status: streamResponse.status,
            headers: {
              ...Object.fromEntries(streamResponse.headers.entries()),
              "Content-Type": "text/plain; charset=utf-8",
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "no-cache, no-transform",
              "Connection": "keep-alive"
            }
          });
        } catch (err) {
          // CLASSIFIED: Only log technically on server, never return trace to user.
          console.error("[chat] endpoint failure", err);
          return new Response("Something went wrong. Please try again.", { status: 500 });
        }
      }
    }
  }
});
