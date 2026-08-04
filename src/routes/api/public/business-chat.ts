/**
 * Public endpoint used by the embeddable website chat widget.
 * Auth is the assistant's public key + the owner's domain allowlist; the
 * subscription and plan limits are re-verified server-side on every message.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  key: z.string().trim().min(8).max(120),
  contactId: z.string().trim().min(4).max(120),
  contactName: z.string().trim().max(80).optional(),
  message: z.string().trim().min(1).max(4000),
  /** §1 Multimodal: an https image URL the visitor attached. */
  imageUrl: z.string().trim().url().max(2000).optional(),
  kind: z.enum(["text", "voice", "image"]).optional(),
});

function cors(origin: string | null): Record<string, string> {
  return {
    "access-control-allow-origin": origin ?? "*",
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "POST, OPTIONS",
    vary: "origin",
  };
}

export const Route = createFileRoute("/api/public/business-chat")({
  server: {
    handlers: {
      OPTIONS: ({ request }) =>
        new Response(null, { status: 204, headers: cors(request.headers.get("origin")) }),
      POST: async ({ request }) => {
        const origin = request.headers.get("origin");
        const headers = { ...cors(origin), "content-type": "application/json" };
        try {
          const parsed = bodySchema.parse(await request.json());
          const { replyByPublicKey } = await import("@/lib/business-assistant.server");
          const result = await replyByPublicKey({
            publicKey: parsed.key,
            contactId: parsed.contactId,
            ...(parsed.contactName ? { contactName: parsed.contactName } : {}),
            message: parsed.message,
            origin,
            ...(parsed.imageUrl ? { imageUrl: parsed.imageUrl } : {}),
            ...(parsed.kind ? { kind: parsed.kind } : {}),
          });
          return new Response(JSON.stringify(result), { headers });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          return new Response(JSON.stringify({ error: message }), { status: 400, headers });
        }
      },
    },
  },
});
