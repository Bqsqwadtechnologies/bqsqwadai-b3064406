/**
 * Conversation history for the BQ Sqwad AI Android app.
 *
 * The website reads history through server functions (TanStack RPC), which a
 * native client cannot speak. This route exposes exactly the same stored
 * conversations over plain HTTP, using the same `chats` collection, the same
 * ownership checks and the same Firebase ID-token verification, so the app and
 * the website always show one identical history.
 *
 * Nothing here changes existing website behaviour: it is an additional
 * transport over the existing storage layer.
 */
import { createFileRoute } from "@tanstack/react-router";

function bearer(request: Request): string {
  return (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

function privateJson(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  headers.set("Pragma", "no-cache");
  headers.set("Vary", "Authorization");
  return Response.json(body, { ...init, headers });
}

const unauthorized = () => privateJson({ error: "Sign in required." }, { status: 401 });

async function readJsonLimited(request: Request, maxBytes: number): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new RangeError("request_too_large");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty_request_body");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new RangeError("request_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}


/**
 * Backward-compatible, non-destructive import from the Android-only Worker
 * history collection. The website's chats collection becomes the shared source
 * of truth. The old record is retained until the user deletes the shared chat.
 */
async function importLegacyWorkerHistory(
  idToken: string,
  uid: string,
  listChatsForUser: (uid: string) => Promise<unknown[]>,
  readChat: (uid: string, chatId: string) => Promise<unknown>,
  isChatDeleted: (uid: string, chatId: string) => Promise<boolean>,
): Promise<void> {
  const workerBase = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";
  const response = await fetch(`${workerBase}/history?limit=100`, {
    headers: { Authorization: `Bearer ${idToken}`, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return;
  const payload = (await response.json().catch(() => null)) as { items?: Array<{ id?: string; title?: string }> } | null;
  const ids = (payload?.items ?? []).map((item) => ({
    id: typeof item.id === "string" ? item.id : "",
    title: typeof item.title === "string" ? item.title : "New chat",
  })).filter((item) => /^[A-Za-z0-9_-]{1,160}$/.test(item.id));
  const existing = await listChatsForUser(uid) as Array<{ id?: string }>;
  const existingIds = new Set(existing.map((item) => String(item.id ?? "")));
  for (const legacy of ids) {
    // A durable tombstone wins over any stale Android/Worker copy.
    // Fail closed if the tombstone store is unavailable: abort this migration
    // pass rather than risk resurrecting deleted conversations.
    if (await isChatDeleted(uid, legacy.id)) continue;
    if (existingIds.has(legacy.id)) continue;
    try {
      const detailResponse = await fetch(`${workerBase}/history/${encodeURIComponent(legacy.id)}`, {
        headers: { Authorization: `Bearer ${idToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!detailResponse.ok) continue;
      const detail = await detailResponse.json().catch(() => null) as
        | { messages?: Array<Record<string, unknown>>; title?: string }
        | null;
      if (!detail) continue;
      const rawMessages = Array.isArray(detail.messages) ? detail.messages : [];
      const messages = rawMessages.map((message, index) => {
        const text = typeof message.text === "string" ? message.text : "";
        return {
          id: typeof message.id === "string" ? message.id : `legacy-${legacy.id}-${index}`,
          role: message.mine === true ? "user" : "assistant",
          parts: text ? [{ type: "text", text }] : [],
          ...(Array.isArray(message.attachments) ? { attachments: message.attachments } : {}),
          ...(typeof message.prompt === "string" ? { prompt: message.prompt } : {}),
          ...(typeof message.imageUrl === "string" ? { imageUrl: message.imageUrl } : {}),
        };
      }).filter((message) => message.parts.length > 0 || "attachments" in message || "imageUrl" in message);
      if (!messages.length) continue;
      // readChat checks ownership. A collision with another user's ID is skipped.
      const already = await readChat(uid, legacy.id);
      if (already) continue;
      const { writeChat } = await import("@/lib/chat.server");
      await writeChat(uid, legacy.id, messages, legacy.title || detail.title || "New chat");
      existingIds.add(legacy.id);
    } catch {
      // Migration is best-effort and safe to retry; the legacy source is not deleted.
    }
  }
}

export const Route = createFileRoute("/api/native/chats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const { requireUid, listChatsForUser, readChat, isChatDeleted } = await import("@/lib/chat.server");
        try {
          const uid = await requireUid(idToken);
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("native_chat_history_read", uid, 120, 60_000);
          const url = new URL(request.url);
          const chatId = url.searchParams.get("chatId");
          if (chatId) {
            const record = await readChat(uid, chatId);
            if (!record) return privateJson({ error: "Conversation not found." }, { status: 404 });
            return privateJson({ chat: record });
          }
          // Import old Android-only Worker history only for list requests. Each
          // record is ownership-checked and import failures leave the legacy source intact.
          await importLegacyWorkerHistory(idToken, uid, listChatsForUser, readChat, isChatDeleted).catch(() => {});
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));
          const summaries = await listChatsForUser(uid);
          const selected = summaries.slice(0, limit);
          // Older website chats predate the lightweight messageCount field.
          // Count only the selected page and avoid loading message bodies for
          // records whose count is already known.
          const chats = await Promise.all(selected.map(async (chat) => {
            if (chat.messageCount > 0 || !chat.preview) return chat;
            try {
              const record = await readChat(uid, chat.id);
              const messages = JSON.parse(record?.messagesJson || "[]");
              return { ...chat, messageCount: Array.isArray(messages) ? messages.length : 0 };
            } catch {
              return chat;
            }
          }));
          return privateJson({ chats, hasMore: summaries.length > limit });
        } catch {
          return unauthorized();
        }
      },

      POST: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        let body: { chatId?: unknown; messages?: unknown; title?: unknown } | null;
        try {
          const parsed = await readJsonLimited(request, 1_200_000);
          body = parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed as { chatId?: unknown; messages?: unknown; title?: unknown }
            : null;
        } catch (error) {
          return privateJson(
            { error: error instanceof RangeError ? "Conversation history payload is too large." : "Invalid conversation history request." },
            { status: error instanceof RangeError ? 413 : 400 },
          );
        }
        const chatId = typeof body?.chatId === "string" ? body.chatId.trim() : "";
        if (!chatId || chatId.length > 120 || !Array.isArray(body?.messages)) {
          return privateJson({ error: "A conversation id and messages are required." }, { status: 400 });
        }
        const title =
          typeof body?.title === "string" && body.title.trim() ? body.title.trim().slice(0, 120) : undefined;

        const { requireUid, writeChat } = await import("@/lib/chat.server");
        try {
          const uid = await requireUid(idToken);
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("native_chat_history_write", uid, 30, 60_000);
          const summary = await writeChat(uid, chatId, body.messages as unknown[], title);
          return privateJson({ chat: summary });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not save the conversation.";
          return privateJson({ error: message }, { status: 400 });
        }
      },

      PATCH: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        let body:
          | { chatId?: unknown; title?: unknown; pinned?: unknown; archived?: unknown }
          | null = null;
        try {
          const parsed = await readJsonLimited(request, 16_384);
          body = parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed as { chatId?: unknown; title?: unknown; pinned?: unknown; archived?: unknown }
            : null;
        } catch (error) {
          return privateJson(
            { error: error instanceof RangeError ? "Conversation update is too large." : "Invalid conversation update." },
            { status: error instanceof RangeError ? 413 : 400 },
          );
        }
        const chatId = typeof body?.chatId === "string" ? body.chatId.trim() : "";
        if (!chatId || chatId.length > 120) {
          return privateJson({ error: "A conversation id is required." }, { status: 400 });
        }
        const patch: { title?: string; pinned?: boolean; archived?: boolean } = {};
        if (typeof body?.title === "string") {
          const title = body.title.trim();
          if (!title || title.length > 120) {
            return privateJson({ error: "Conversation title must be between 1 and 120 characters." }, { status: 400 });
          }
          patch.title = title;
        }
        if (typeof body?.pinned === "boolean") patch.pinned = body.pinned;
        if (typeof body?.archived === "boolean") patch.archived = body.archived;
        if (Object.keys(patch).length === 0) {
          return privateJson({ error: "No supported conversation changes were supplied." }, { status: 400 });
        }
        const { requireUid, patchChat, readChat } = await import("@/lib/chat.server");
        try {
          const uid = await requireUid(idToken);
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("native_chat_history_patch", uid, 60, 60_000);
          await patchChat(uid, chatId, patch);
          const chat = await readChat(uid, chatId);
          return chat
            ? privateJson({ chat })
            : privateJson({ error: "Conversation not found." }, { status: 404 });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not update the conversation.";
          return privateJson({ error: message }, { status: 400 });
        }
      },

      DELETE: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const chatId = new URL(request.url).searchParams.get("chatId")?.trim();
        if (!chatId) return privateJson({ error: "A conversation id is required." }, { status: 400 });
        const { requireUid, removeChat } = await import("@/lib/chat.server");
        try {
          const uid = await requireUid(idToken);
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("native_chat_history_delete", uid, 30, 60_000);
          await removeChat(uid, chatId);
          // Best-effort removal of the old Worker copy prevents deleted legacy
          // chats from being re-imported on a later list request.
          await fetch(`https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/history/${encodeURIComponent(chatId)}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${idToken}` },
          }).catch(() => undefined);
          return privateJson({ ok: true });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not delete the conversation.";
          return privateJson({ error: message }, { status: 400 });
        }
      },
    },
  },
});
