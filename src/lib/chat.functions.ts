import { createServerFn } from "@tanstack/react-start";
import { enforceRateLimit } from "@/lib/guard.server";
import {
  listChatsForUser,
  patchChat,
  readChat,
  removeAllChats,
  removeChat,
  requireUid,
  writeChat,
} from "@/lib/chat.server";

export const listMyChats = createServerFn({ method: "POST" })
  .inputValidator((input: { idToken: string }) => input)
  .handler(async ({ data }) => {
    const uid = await requireUid(data.idToken);
    await enforceRateLimit("chat_history_read", uid, 120, 60_000);
    return { chats: await listChatsForUser(uid) };
  });

export const getMyChat = createServerFn({ method: "POST" })
  .inputValidator((input: { idToken: string; chatId: string }) => input)
  .handler(async ({ data }) => {
    const uid = await requireUid(data.idToken);
    await enforceRateLimit("chat_history_read", uid, 120, 60_000);
    return { chat: await readChat(uid, data.chatId) };
  });

export const saveMyChat = createServerFn({ method: "POST" })
  .inputValidator(
    (input: { idToken: string; chatId: string; messagesJson: string; title?: string }) => input,
  )
  .handler(async ({ data }) => {
    const uid = await requireUid(data.idToken);
    await enforceRateLimit("chat_history_write", uid, 30, 60_000);
    if (new TextEncoder().encode(data.messagesJson).byteLength > 1_000_000) {
      throw new Error("Conversation history payload is too large.");
    }
    const parsed = JSON.parse(data.messagesJson) as unknown[];
    return {
      chat: await writeChat(uid, data.chatId, Array.isArray(parsed) ? parsed : [], data.title),
    };
  });

export const updateMyChat = createServerFn({ method: "POST" })
  .inputValidator(
    (input: {
      idToken: string;
      chatId: string;
      title?: string;
      pinned?: boolean;
      archived?: boolean;
    }) => input,
  )
  .handler(async ({ data }) => {
    const uid = await requireUid(data.idToken);
    await enforceRateLimit("chat_history_patch", uid, 60, 60_000);
    const { title, pinned, archived } = data;
    const patch: Record<string, unknown> = {};
    if (typeof title === "string") patch.title = title;
    if (typeof pinned === "boolean") patch.pinned = pinned;
    if (typeof archived === "boolean") patch.archived = archived;
    await patchChat(uid, data.chatId, patch);
    return { ok: true };
  });

export const deleteMyChat = createServerFn({ method: "POST" })
  .inputValidator((input: { idToken: string; chatId: string }) => input)
  .handler(async ({ data }) => {
    const uid = await requireUid(data.idToken);
    await enforceRateLimit("chat_history_delete", uid, 30, 60_000);
    await removeChat(uid, data.chatId);
    return { ok: true };
  });

export const deleteAllMyChats = createServerFn({ method: "POST" })
  .inputValidator((input: { idToken: string }) => input)
  .handler(async ({ data }) => {
    const uid = await requireUid(data.idToken);
    await enforceRateLimit("chat_history_delete_all", uid, 3, 60_000);
    return { deleted: await removeAllChats(uid) };
  });
