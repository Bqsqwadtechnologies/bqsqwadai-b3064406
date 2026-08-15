/**
 * Meta webhook for WhatsApp Business, Facebook Messenger and Instagram.
 * GET  — subscription verification (hub.verify_token is matched against the
 *        per-channel token generated when the business connected the channel).
 * POST — inbound customer messages, answered by that business's assistant and
 *        sent back through the Graph API with the encrypted page token.
 */
import { createFileRoute } from "@tanstack/react-router";
const GRAPH = "https://graph.facebook.com/v21.0";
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
                if (!channel)
                    return new Response("forbidden", { status: 403 });
                return new Response(challenge, { headers: { "content-type": "text/plain" } });
            },
            POST: async ({ request }) => {
                const body = (await request.json().catch(() => null));
                if (!body?.entry?.length)
                    return new Response("ok");
                const workspace = await import("@/lib/business-workspace.server");
                const { replyAsAssistant } = await import("@/lib/business-assistant.server");
                for (const entry of body.entry) {
                    // WhatsApp Cloud API
                    for (const change of entry.changes ?? []) {
                        const phoneId = change.value?.metadata?.phone_number_id;
                        const inbound = change.value?.messages?.[0];
                        const text = inbound?.text?.body?.trim();
                        if (!phoneId || !inbound?.from || !text)
                            continue;
                        const row = await workspace.findChannel("whatsapp", phoneId);
                        if (!row)
                            continue;
                        const found = await workspace.channelToken(String(row.id));
                        const assistant = await workspace.getAssistantById(String(row.assistantId ?? ""));
                        if (!found || !assistant)
                            continue;
                        let reply = "Sorry, I am unavailable right now.";
                        try {
                            reply = (await replyAsAssistant({
                                assistant,
                                channel: "whatsapp",
                                contactId: inbound.from,
                                contactName: change.value?.contacts?.[0]?.profile?.name ?? "WhatsApp user",
                                message: text,
                            })).reply;
                        }
                        catch (error) {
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
                        if (!senderId || !text || !entry.id)
                            continue;
                        const row = (await workspace.findChannel("messenger", entry.id)) ??
                            (await workspace.findChannel("instagram", entry.id));
                        if (!row)
                            continue;
                        const found = await workspace.channelToken(String(row.id));
                        const assistant = await workspace.getAssistantById(String(row.assistantId ?? ""));
                        if (!found || !assistant)
                            continue;
                        const kind = String(row.kind) === "instagram" ? "instagram" : "messenger";
                        let reply = "Sorry, I am unavailable right now.";
                        try {
                            reply = (await replyAsAssistant({
                                assistant,
                                channel: kind,
                                contactId: senderId,
                                contactName: kind === "instagram" ? "Instagram user" : "Messenger user",
                                message: text,
                            })).reply;
                        }
                        catch (error) {
                            reply = error instanceof Error ? error.message : reply;
                        }
                        await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(found.token)}`, {
                            method: "POST",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({ recipient: { id: senderId }, message: { text: reply } }),
                        });
                    }
                }
                return new Response("ok");
            },
        },
    },
});
