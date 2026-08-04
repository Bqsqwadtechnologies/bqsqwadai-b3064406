/**
 * Outbound channel delivery — server only.
 *
 * Used by the proactive outreach engine and by human handoff notifications to
 * push a message to a customer on the channel they last used. Tokens are
 * decrypted per call and never returned to the client.
 */
import { channelToken, listChannels } from "@/lib/business-workspace.server";
import type { ChannelKind } from "@/lib/business-catalog";

const GRAPH = "https://graph.facebook.com/v21.0";

export async function deliverOutbound(input: {
  ownerUid: string;
  assistantId: string;
  channel: ChannelKind;
  contactId: string;
  text: string;
}): Promise<boolean> {
  if (!input.contactId || input.channel === "widget") return false;

  const channel = (await listChannels(input.ownerUid)).find(
    (c) => c.kind === input.channel && c.assistantId === input.assistantId,
  );
  if (!channel) return false;
  const creds = await channelToken(channel.id);
  if (!creds) return false;
  const token = creds.token;
  const text = input.text.slice(0, 3500);

  const post = async (url: string, body: unknown): Promise<boolean> => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.ok;
  };

  if (input.channel === "telegram") {
    return post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: input.contactId,
      text,
    });
  }

  if (input.channel === "whatsapp") {
    return post(
      `${GRAPH}/${channel.externalId}/messages?access_token=${encodeURIComponent(token)}`,
      {
        messaging_product: "whatsapp",
        to: input.contactId,
        type: "text",
        text: { body: text },
      },
    );
  }

  // Messenger + Instagram share the Send API shape.
  return post(`${GRAPH}/me/messages?access_token=${encodeURIComponent(token)}`, {
    recipient: { id: input.contactId },
    messaging_type: "RESPONSE",
    message: { text },
  });
}
