import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";

export type MessageFeedback = {
  id: string;
  uid: string;
  email?: string;
  chatId: string;
  messageId: string;
  type: "like" | "dislike";
  reason?: string;
  createdAt: string;
  updatedAt: string;
};

const COLLECTION = "messageFeedback";

export async function getMessageFeedback(uid: string, messageId: string): Promise<MessageFeedback | null> {
  const q = await adminQuery({
    from: [{ collectionId: COLLECTION }],
    where: {
      compositeFilter: {
        op: "AND",
        filters: [
          { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } },
          { fieldFilter: { field: { fieldPath: "messageId" }, op: "EQUAL", value: { stringValue: messageId } } }
        ]
      }
    },
    limit: 1
  });
  
  if (!q.length) return null;
  const row = q[0];
  return {
    id: row.id as string,
    uid: row.uid as string,
    email: row.email as string,
    chatId: row.chatId as string,
    messageId: row.messageId as string,
    type: row.type as "like" | "dislike",
    reason: row.reason as string,
    createdAt: row.createdAt as string,
    updatedAt: row.updatedAt as string,
  };
}

export async function saveMessageFeedback(uid: string, data: { chatId: string; messageId: string; type: "like" | "dislike" | null; reason?: string; email?: string }): Promise<void> {
  const existing = await getMessageFeedback(uid, data.messageId);
  
  if (data.type === null) {
    if (existing) {
      await adminDeleteDoc(`${COLLECTION}/${existing.id}`);
    }
    return;
  }

  const now = new Date().toISOString();
  const id = existing?.id || newId();
  
  await adminSetDoc(`${COLLECTION}/${id}`, {
    uid,
    email: (data.email || "").slice(0, 200),
    chatId: data.chatId,
    messageId: data.messageId,
    type: data.type,
    reason: data.reason || "",
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });
}
