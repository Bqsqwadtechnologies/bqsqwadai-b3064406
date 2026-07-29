import {
  adminDeleteDoc,
  adminGetDoc,
  adminQuery,
  adminSetDoc,
  verifyIdToken,
} from "@/lib/firebase-admin.server";

export type ChatSummary = {
  id: string;
  title: string;
  preview: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  archived: boolean;
};

export type ChatRecord = ChatSummary & {
  messages: unknown[];
};

const COLLECTION = "chats";

export function newChatId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function requireUid(idToken: string): Promise<string> {
  const user = await verifyIdToken(idToken);
  return user.uid;
}

function toSummary(id: string, row: Record<string, unknown>): ChatSummary {
  return {
    id,
    title: (row.title as string) || "New chat",
    preview: (row.preview as string) || "",
    createdAt: (row.createdAt as string) || new Date().toISOString(),
    updatedAt: (row.updatedAt as string) || (row.createdAt as string) || new Date().toISOString(),
    pinned: row.pinned === true,
    archived: row.archived === true,
  };
}

export async function listChatsForUser(uid: string): Promise<ChatSummary[]> {
  const rows = await adminQuery({
    from: [{ collectionId: COLLECTION }],
    where: {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
    },
    select: {
      fields: [
        { fieldPath: "title" },
        { fieldPath: "preview" },
        { fieldPath: "createdAt" },
        { fieldPath: "updatedAt" },
        { fieldPath: "pinned" },
        { fieldPath: "archived" },
      ],
    },
    limit: 300,
  });

  return rows
    .map((row) => toSummary(row.id as string, row))
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export async function readChat(uid: string, chatId: string): Promise<ChatRecord | null> {
  const row = await adminGetDoc(`${COLLECTION}/${chatId}`);
  if (!row || row.uid !== uid) return null;
  let messages: unknown[] = [];
  try {
    messages = row.messages ? (JSON.parse(row.messages as string) as unknown[]) : [];
  } catch {
    messages = [];
  }
  return { ...toSummary(chatId, row), messages: Array.isArray(messages) ? messages : [] };
}

function firstText(messages: unknown[]): string {
  for (const message of messages) {
    const m = message as { role?: string; parts?: Array<{ type?: string; text?: string }> };
    if (m?.role !== "user") continue;
    const text = (m.parts ?? [])
      .filter((p) => p?.type === "text" && typeof p.text === "string")
      .map((p) => p.text as string)
      .join(" ")
      .trim();
    if (text) return text;
  }
  return "";
}

function lastText(messages: unknown[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i] as { parts?: Array<{ type?: string; text?: string }> };
    const text = (m?.parts ?? [])
      .filter((p) => p?.type === "text" && typeof p.text === "string")
      .map((p) => p.text as string)
      .join(" ")
      .trim();
    if (text) return text;
  }
  return "";
}

export function deriveTitle(messages: unknown[]): string {
  const text = firstText(messages).replace(/\s+/g, " ").trim();
  if (!text) return "New chat";
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

export async function writeChat(
  uid: string,
  chatId: string,
  messages: unknown[],
  title?: string,
): Promise<ChatSummary> {
  const existing = await adminGetDoc(`${COLLECTION}/${chatId}`);
  if (existing && existing.uid !== uid) throw new Error("Chat not found");
  const now = new Date().toISOString();
  const preview = lastText(messages).slice(0, 160);
  const record = {
    uid,
    title: title || (existing?.title as string) || deriveTitle(messages),
    preview,
    messages: JSON.stringify(messages),
    createdAt: (existing?.createdAt as string) || now,
    updatedAt: now,
    pinned: existing?.pinned === true,
    archived: existing?.archived === true,
  };
  await adminSetDoc(`${COLLECTION}/${chatId}`, record);
  return toSummary(chatId, record);
}

export async function patchChat(
  uid: string,
  chatId: string,
  patch: Partial<{ title: string; pinned: boolean; archived: boolean }>,
): Promise<void> {
  const existing = await adminGetDoc(`${COLLECTION}/${chatId}`);
  if (!existing || existing.uid !== uid) throw new Error("Chat not found");
  await adminSetDoc(`${COLLECTION}/${chatId}`, { ...patch, updatedAt: new Date().toISOString() });
}

export async function removeChat(uid: string, chatId: string): Promise<void> {
  const existing = await adminGetDoc(`${COLLECTION}/${chatId}`);
  if (!existing || existing.uid !== uid) return;
  await adminDeleteDoc(`${COLLECTION}/${chatId}`);
}

export async function removeAllChats(uid: string): Promise<number> {
  const chats = await listChatsForUser(uid);
  for (const chat of chats) {
    await adminDeleteDoc(`${COLLECTION}/${chat.id}`);
  }
  return chats.length;
}