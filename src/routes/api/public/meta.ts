/**
 * Meta webhook for WhatsApp Business, Facebook Messenger and Instagram.
 * GET  — subscription verification (hub.verify_token is matched against the
 *        per-channel token generated when the business connected the channel).
 * POST — inbound customer messages, answered by that business's assistant and
 *        sent back through the Graph API with the encrypted page token.
 */
import { createFileRoute } from "@tanstack/react-router";

const GRAPH = "https://graph.facebook.com/v21.0";

type MetaBody = {
  object?: string;
  entry?: Array<{
    id?: string;
    messaging?: Array<{ sender?: { id?: string }; message?: { text?: string } }>;
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: Array<{ profile?: { name?: string } }>;
        messages?: Array<{ from?: string; text?: { body?: string } }>;
      };
    }>;
  }>;
};

async function validSignature(raw: string, header: string | null, secret: string): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  const got = header.slice(7).toLowerCase();
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export const Route = createFileRoute("/api/public/meta")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const verify = params.get("hub.verify_token") ?? "";
        const challenge = params.get("hub.challenge") ?? "";
        if (params.get("hub.mode") !== "subscribe" || !verify) {
          return new Response("bad request", { status: 400 });
        }
        const { findChannelByVerifyToken } = await import("@/lib/business-workspace.server");
        const channel = await findChannelByVerifyToken(verify);
        if (!channel) return new Response("forbidden", { status: 403 });
        return new Response(challenge, { headers: { "content-type": "text/plain", "X-Robots-Tag": "noindex" } });
      },
      POST: async ({ request }) => {
        // Only Meta can deliver events: verify the X-Hub-Signature-256 HMAC.
        const appSecret = process.env["META_APP_SECRET"];
        if (!appSecret) return new Response("Not configured", { status: 503 });
        const raw = await request.text();
        if (!(await validSignature(raw, request.headers.get("x-hub-signature-256"), appSecret))) {
          return new Response("forbidden", { status: 403 });
        }
        let body: MetaBody | null = null;
        try { body = JSON.parse(raw) as MetaBody; } catch { body = null; }
        if (!body?.entry?.length) return new Response("ok");

        const workspace = await import("@/lib/business-workspace.server");
        const { replyAsAssistant } = await import("@/lib/business-assistant.server");

        for (const entry of body.entry) {
          // WhatsApp Cloud API
          for (const change of entry.changes ?? []) {
            const phoneId = change.value?.metadata?.phone_number_id;
            const inbound = change.value?.messages?.[0];
            const text = inbound?.text?.body?.trim();
            if (!phoneId || !inbound?.from || !text) continue;
            const row = await workspace.findChannel("whatsapp", phoneId);
            if (!row) continue;
            const found = await workspace.channelToken(String(row.id));
            const assistant = await workspace.getAssistantById(String(row.assistantId ?? ""));
            if (!found || !assistant) continue;
            let reply = "Sorry, I am unavailable right now.";
            try {
              reply = (
                await replyAsAssistant({
                  assistant,
                  channel: "whatsapp",
                  contactId: inbound.from,
                  contactName: change.value?.contacts?.[0]?.profile?.name ?? "WhatsApp user",
                  message: text,
                })
              ).reply;
            } catch (error) {
              reply = error instanceof Error ? error.message : reply;
            }
            await fetch(`${GRAPH}/${phoneId}/messages`, {
              method: "POST",
              headers: {
                authorization: `Bearer ${found.token}`,
                "content-type": "application/json",
              },
              body: JSON.stringify({
                messaging_product: "whatsapp",
                to: inbound.from,
                type: "text",
                text: { body: reply },
              }),
            });
          }

          // Messenger + Instagram messaging
          for (const event of entry.messaging ?? []) {
            const senderId = event.sender?.id;
            const text = event.message?.text?.trim();
            if (!senderId || !text || !entry.id) continue;
            const row =
              (await workspace.findChannel("messenger", entry.id)) ??
              (await workspace.findChannel("instagram", entry.id));
            if (!row) continue;
            const found = await workspace.channelToken(String(row.id));
            const assistant = await workspace.getAssistantById(String(row.assistantId ?? ""));
            if (!found || !assistant) continue;
            const kind = String(row.kind) === "instagram" ? "instagram" : "messenger";
            let reply = "Sorry, I am unavailable right now.";
            try {
              reply = (
                await replyAsAssistant({
                  assistant,
                  channel: kind,
                  contactId: senderId,
                  contactName: kind === "instagram" ? "Instagram user" : "Messenger user",
                  message: text,
                })
              ).reply;
            } catch (error) {
              reply = error instanceof Error ? error.message : reply;
            }
            await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(found.token)}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ recipient: { id: senderId }, message: { text: reply } }),
            });
          }
        }
        return new Response("ok", { headers: { "X-Robots-Tag": "noindex" } });
      },
    },
  },
});
