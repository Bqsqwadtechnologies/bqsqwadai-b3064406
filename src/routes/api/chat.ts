import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, tool, type UIMessage } from "ai";
import { z } from "zod";
import {
  BQ_SYSTEM_PROMPT,
  noteProviderFailure,
  noteProviderSuccess,
  resolveChatProviders,
} from "@/lib/ai-gateway.server";
import { 
  OFFICIAL_CHARACTERS, 
  BQ_ANIMATION_STYLE 
} from "@/lib/animation-catalog";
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

function classifyProviderError(raw: string): {
  kind: "rate-limit" | "timeout" | "auth" | "bad-request" | "server" | "network" | "unknown";
  message: string;
  retryAfterSeconds?: number;
} {
  const lower = raw.toLowerCase();
  const retryMatch = /retry in ([\d.]+)\s*s/.exec(lower);
  const retryAfterSeconds = retryMatch ? Math.ceil(Number(retryMatch[1])) : undefined;

  if (/\b429\b|rate limit|too many requests|quota|resource_exhausted/.test(lower)) {
    return { kind: "rate-limit", message: "Something went wrong. Please try again." };
  }
  return { kind: "unknown", message: "Something went wrong. Please try again." };
}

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
        const t0 = Date.now();
        const {
          messages,
          idToken,
          chatId,
          userName,
          deep,
          requestId: clientRequestId,
          attachments,
        } = (await request.json()) as ChatRequestBody;

        if (!Array.isArray(messages)) return new Response("Messages are required", { status: 400 });

        const { selectAssistant, clampAssistantInput } = await import("@/lib/assistant.server");
        const uiMessages = messages as UIMessage[];
        const routingProbe = [...uiMessages].reverse().find((m) => m.role === "user");
        let routingText = clampAssistantInput(
          (routingProbe?.parts ?? [])
            .map((part) => (part.type === "text" ? (part as any).text : ""))
            .join(" ")
            .trim()
        );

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
          await ensureChatProfile(idToken);
        } catch (e) {
          return new Response("Session expired", { status: 401 });
        }

        const chatCost = estimateChatCost(orchestrationPlan.tier, routingText.length, hasAttachments);
        const reservation = await reserveChatCredits(uid, chatCost, { model: MODEL_ID, feature: "chat" });
        if (!reservation.allowed) return new Response("Insufficient credits", { status: 402 });

        try {
          const result = streamText({
            model: resolved.model as any,
            system: BQ_SYSTEM_PROMPT,
            messages: convertToModelMessages(trimHistory(uiMessages)),
            onFinish: async (res) => {
                await settleChatReservation(uid, reservation.id, {
                  tokens: (res.usage?.inputTokens ?? 0) + (res.usage?.outputTokens ?? 0),
                  model: MODEL_ID,
                  requestId: (clientRequestId as string) || reservation.id,
                });
                // Persist asynchronously
                void import("@/lib/chat.server").then(({ writeChat }) => {
                  writeChat(uid, (chatId as string) || "default", [...uiMessages, { role: "assistant", content: res.text, parts: [{ type: "text", text: res.text }] } as any]);
                });
            }
          });
          return result.toDataStreamResponse();
        } catch (err) {
          const { message } = classifyProviderError(String(err));
          return new Response(message, { status: 500 });
        }
      }
    }
  }
});
