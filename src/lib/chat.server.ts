import {
  adminDeleteDoc,
  adminGetDoc,
  adminQuery,
  adminSetDoc,
  adminUpdateAtomic,
  verifyIdToken,
} from "@/lib/firebase-admin.server";
import { verifyCredits } from "@/lib/credits.server";


export type ChatSummary = {
  id: string;
  title: string;
  preview: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  archived: boolean;
  messageCount: number;
};

export type ChatRecord = ChatSummary & {
  messagesJson: string;
  rollingSummary: string;
};

const COLLECTION = "chats";
const DELETED_CHATS_COLLECTION = "chatDeletionTombstones";

function deletionTombstonePath(uid: string, chatId: string): string {
  return `${DELETED_CHATS_COLLECTION}/${uid}_${chatId}`;
}

/** Durable marker prevents legacy Android copies from resurrecting deleted chats. */
export async function isChatDeleted(uid: string, chatId: string): Promise<boolean> {
  return Boolean(await adminGetDoc(deletionTombstonePath(uid, chatId)));
}

async function writeChatDeletionTombstone(uid: string, chatId: string): Promise<void> {
  await adminSetDoc(deletionTombstonePath(uid, chatId), {
    uid,
    chatId,
    deletedAt: new Date().toISOString(),
    source: "shared_chat_history",
  });
}

export function newChatId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const token = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `c_${token}`;
}

function assertChatId(chatId: string): void {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(chatId)) {
    throw new Error("Invalid conversation id.");
  }
}

export async function requireUid(idToken: string): Promise<string> {
  const user = await verifyIdToken(idToken);
  return user.uid;
}

function slugUsername(email: string, uid: string) {
  const base = email.split("@")[0]?.replace(/[^a-zA-Z0-9]/g, "_") || "user";
  return `${base}_${uid.slice(0, 6)}`;
}

function newUserId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `BQ-${hex.slice(0, 12).toUpperCase()}`;
}

/**
 * Ensures the caller has a Firestore user profile and has received the one-time
 * welcome grant. This is a no-op once the profile exists, so it is safe to call
 * at the start of every chat request.
 */
export async function ensureChatProfile(idToken: string): Promise<void> {
  const user = await verifyIdToken(idToken);
  const path = `users/${user.uid}`;
  const existing = await adminGetDoc(path);
  if (existing) {
    // No-op: BQ Sqwad AI grants no welcome or bonus credits.
    return;
  }

  const now = new Date();
  await adminUpdateAtomic(path, (current) => ({ patch: current ? { updatedAt: current.updatedAt ?? now } : {
    uid: user.uid,
    userId: newUserId(),
    fullName: user.name || "",
    username: slugUsername(user.email ?? "", user.uid),
    email: user.email ?? "",
    emailVerified: user.emailVerified ?? false,
    profilePhoto: user.picture || "",
    createdAt: now,
    lastLogin: now,
    country: "",
    subscriptionPlan: "free",
    onlineStatus: true,
    role: user.isAdmin ? "admin" : "user",
    credits: 0,
    memoryEnabled: false,
  }, result: true }));
  // No-op: BQ Sqwad AI grants no welcome or bonus credits.
}


function toSummary(id: string, row: Record<string, unknown>): ChatSummary {
  return {
    id,
    // Keep the neutral placeholder until the client supplies a completed title.
    // User-renamed and generated titles are both valid conversation headings.
    title: (row.titleIsUserDefined === true || row.titleGenerated === true) && typeof row.title === "string" && row.title.trim()
      ? row.title
      : "New chat",
    preview: typeof row.preview === "string" && row.preview.trim() ? row.preview : "Conversation",
    createdAt: (row.createdAt as string) || new Date().toISOString(),
    updatedAt: (row.updatedAt as string) || (row.createdAt as string) || new Date().toISOString(),
    pinned: row.pinned === true,
    archived: row.archived === true,
    messageCount: Math.max(0, Number(row.messageCount ?? 0)),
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
        { fieldPath: "titleGenerated" },
        { fieldPath: "preview" },
        { fieldPath: "createdAt" },
        { fieldPath: "updatedAt" },
        { fieldPath: "pinned" },
        { fieldPath: "archived" },
        { fieldPath: "messageCount" },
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
  assertChatId(chatId);
  const row = await adminGetDoc(`${COLLECTION}/${chatId}`);
  if (!row || row.uid !== uid) return null;
  const messagesJson = typeof row.messages === "string" ? row.messages : "[]";
  return { ...toSummary(chatId, row), messagesJson, rollingSummary: typeof row.rollingSummary === "string" ? row.rollingSummary : "" };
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
  return writeChatInner(uid, chatId, messages, title);
}

// Firestore rejects any document field larger than 1 MiB, so a long chat used to
// fail to save entirely (silently losing history). Shrink heavy inline payloads
// first, then drop the oldest turns until the serialised array fits.
const MAX_MESSAGES_BYTES = 900_000;

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function shrinkPart(part: unknown): unknown {
  if (!part || typeof part !== "object") return part;
  const p = part as Record<string, unknown>;
  const next: Record<string, unknown> = { ...p };
  for (const key of ["url", "image", "data", "mediaUrl", "base64"]) {
    const value = next[key];
    if (typeof value === "string" && value.startsWith("data:") && value.length > 8000) {
      // Multimodal Integrity: Preserve essential metadata while stripping the heavy payload.
      next.preservedMetadata = { 
        name: next.name || "attachment", 
        contentType: next.contentType || "application/octet-stream",
        size: next.size,
        wasStripped: true 
      };
      next[key] = "[inline media removed to save space]";
    }
  }
  for (const key of ["output", "result", "input"]) {
    const value = next[key];
    if (typeof value === "string" && byteLength(value) > 20_000) {
      next[key] = `${value.slice(0, 20_000)}… [truncated]`;
    } else if (value && typeof value === "object") {
      const json = JSON.stringify(value);
      if (byteLength(json) > 40_000) next[key] = { truncated: true };
    }
  }
  if (typeof next.text === "string" && byteLength(next.text) > 200_000) {
    next.text = `${next.text.slice(0, 200_000)}… [truncated]`;
  }
  return next;
}

function shrinkMessage(message: unknown): unknown {
  if (!message || typeof message !== "object") return message;
  const m = message as Record<string, unknown>;
  const existingParts = Array.isArray(m.parts) ? m.parts : [];
  const legacyImageUrl = typeof m.imageUrl === "string" && /^https:\/\//i.test(m.imageUrl)
    ? m.imageUrl
    : null;
  const hasLegacyImagePart = legacyImageUrl && existingParts.some((part) => {
    if (!part || typeof part !== "object") return false;
    const value = part as Record<string, unknown>;
    return value.type === "file" && String(value.url ?? "") === legacyImageUrl;
  });
  // Keep the old imageUrl field for older clients and normalize it into the
  // shared AI SDK file-part contract for all current clients.
  const normalizedParts = legacyImageUrl && !hasLegacyImagePart
    ? [...existingParts, {
        type: "file",
        mediaType: "image/png",
        url: legacyImageUrl,
        filename: "Generated image.png",
      }]
    : existingParts;
  if (!Array.isArray(m.parts) && !legacyImageUrl) return m;
  return { ...m, parts: normalizedParts.map(shrinkPart) };
}

export function compactMessages(messages: unknown[]): string {
  let list = messages.map(shrinkMessage);
  let json = JSON.stringify(list);
  if (byteLength(json) <= MAX_MESSAGES_BYTES) return json;
  // Drop oldest turns (keep at least the final exchange) until it fits.
  while (list.length > 2 && byteLength(json) > MAX_MESSAGES_BYTES) {
    list = list.slice(1);
    json = JSON.stringify(list);
  }
  if (byteLength(json) <= MAX_MESSAGES_BYTES) return json;
  const last = list[list.length - 1];
  const fallback = JSON.stringify([last]);
  return byteLength(fallback) <= MAX_MESSAGES_BYTES ? fallback : "[]";
}

async function writeChatInner(
  uid: string,
  chatId: string,
  messages: unknown[],
  title?: string,
): Promise<ChatSummary> {
  assertChatId(chatId);
  if (await isChatDeleted(uid, chatId)) {
    throw new Error("This conversation was deleted and cannot be restored from an older device copy.");
  }
  const now = new Date().toISOString();
  const suppliedTitle = typeof title === "string" ? title.replace(/\\s+/g, " ").trim().slice(0, 120) : "";
  const isCompletedTitle = Boolean(suppliedTitle) && suppliedTitle.toLowerCase() !== "new chat" &&
    suppliedTitle.toLowerCase() !== "conversation";
  // Keep the preview neutral; the title is supplied separately by the app's
  // conversation-title generation flow once it has produced a meaningful title.
  const preview = "Conversation";
  // Retain a compact extractive summary of older turns alongside the full
  // transcript. The chat endpoint can prepend it when a client sends only
  // the latest window of messages.
  const olderTurns = messages.slice(0, Math.max(0, messages.length - 12));
  const summaryLines = olderTurns.map((raw) => {
    if (!raw || typeof raw !== "object") return "";
    const message = raw as { role?: unknown; parts?: Array<{ type?: unknown; text?: unknown }> };
    const text = (message.parts ?? [])
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => String(part.text))
      .join(" ")
      .replace(/\\s+/g, " ")
      .trim();
    if (!text) return "";
    const role = message.role === "user" ? "User" : message.role === "assistant" ? "BQ" : "";
    return role ? `${role}: ${text.slice(0, 700)}` : "";
  }).filter(Boolean);
  const rollingSummary = summaryLines.join("\n").slice(-5_000);
  const messagesJson = compactMessages(messages);
  const record = await adminUpdateAtomic(`${COLLECTION}/${chatId}`, (existing) => {
    // A client-chosen chat ID must never let a concurrent first-save race
    // overwrite another account's document.
    if (existing && existing.uid !== uid) throw new Error("Chat not found");
    const next = {
      uid,
      // An explicit user rename always wins. Otherwise accept a completed title
      // from the client and keep it stable on subsequent transcript saves.
      title: existing?.titleIsUserDefined === true && typeof existing.title === "string"
        ? existing.title
        : isCompletedTitle
          ? suppliedTitle
          : existing?.titleGenerated === true && typeof existing.title === "string"
            ? existing.title
            : "New chat",
      titleIsUserDefined: existing?.titleIsUserDefined === true,
      titleGenerated: existing?.titleIsUserDefined === true
        ? false
        : isCompletedTitle || existing?.titleGenerated === true,
      preview,
      rollingSummary,
      messages: messagesJson,
      messageCount: messages.length,
      createdAt: (existing?.createdAt as string) || now,
      updatedAt: now,
      pinned: existing?.pinned === true,
      archived: existing?.archived === true,
    };
    return { patch: next, result: next };
  });
  return toSummary(chatId, record);
}

export async function patchChat(
  uid: string,
  chatId: string,
  patch: Partial<{ title: string; pinned: boolean; archived: boolean }>,
): Promise<void> {
  assertChatId(chatId);
  await adminUpdateAtomic(`${COLLECTION}/${chatId}`, (existing) => {
    if (!existing || existing.uid !== uid) {
      throw new Error("You do not have permission to modify this conversation.");
    }
    return {
      patch: {
        ...patch,
        ...(typeof patch.title === "string" ? { titleIsUserDefined: true } : {}),
        updatedAt: new Date().toISOString(),
      },
      result: undefined,
    };
  });
}

export async function removeChat(uid: string, chatId: string): Promise<void> {
  assertChatId(chatId);
  const existing = await adminGetDoc(`${COLLECTION}/${chatId}`);
  if (!existing || existing.uid !== uid) {
    throw new Error("You do not have permission to delete this conversation.");
  }
  // Write the tombstone first. If deletion fails part-way through, the legacy
  // import path still cannot resurrect the conversation.
  await writeChatDeletionTombstone(uid, chatId);
  await adminDeleteDoc(`${COLLECTION}/${chatId}`);
}

export async function removeAllChats(uid: string): Promise<number> {
  const chats = await listChatsForUser(uid);
  // Tombstone every ID before deleting any records so a partial failure cannot
  // make an already-deleted chat reappear from Android's legacy Worker history.
  for (const chat of chats) {
    await writeChatDeletionTombstone(uid, chat.id);
  }
  for (const chat of chats) {
    await adminDeleteDoc(`${COLLECTION}/${chat.id}`);
  }
  return chats.length;
}
