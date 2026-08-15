/**
 * Telegram Bot webhook. Registered by `connectTelegram` with a secret token, so
 * only Telegram can post here. Routes real customer messages to the business's
 * assistant and sends the reply back through the Bot API.
 */
import { createFileRoute } from "@tanstack/react-router";
/** Constant-time string compare so a wrong secret leaks no timing signal. */
function safeEqual(a, b) {
    if (a.length !== b.length)
        return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1)
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}
export const Route = createFileRoute("/api/public/telegram")({
    server: {
        handlers: {
            POST: async ({ request }) => {
                const channelId = new URL(request.url).searchParams.get("c") ?? "";
                if (!channelId)
                    return new Response("missing channel", { status: 400 });
                const workspace = await import("@/lib/business-workspace.server");
                const found = await workspace.channelToken(channelId);
                if (!found)
                    return new Response("unknown channel", { status: 404 });
                const secret = request.headers.get("x-telegram-bot-api-secret-token");
                const expected = String(found.row.verifyToken ?? "");
                if (!secret || expected.length === 0 || !safeEqual(secret, expected)) {
                    return new Response("invalid secret", { status: 401 });
                }
                const update = (await request.json().catch(() => null));
                const message = update?.message;
                const text = message?.text?.trim();
                if (!message || !text)
                    return new Response("ok");
                const assistant = await workspace.getAssistantById(String(found.row.assistantId ?? ""));
                if (!assistant)
                    return new Response("ok");
                let reply = "Sorry, I am unavailable right now.";
                try {
                    const { replyAsAssistant } = await import("@/lib/business-assistant.server");
                    const result = await replyAsAssistant({
                        assistant,
                        channel: "telegram",
                        contactId: String(message.chat.id),
                        contactName: message.chat.first_name ?? message.chat.username ?? "Telegram user",
                        message: text,
                    });
                    reply = result.reply;
                }
                catch (error) {
                    reply = error instanceof Error ? error.message : reply;
                }
                await fetch(`https://api.telegram.org/bot${found.token}/sendMessage`, {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ chat_id: message.chat.id, text: reply }),
                });
                return new Response("ok");
            },
        },
    },
});
