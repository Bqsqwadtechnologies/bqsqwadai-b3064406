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

const unauthorized = () => Response.json({ error: "Sign in required." }, { status: 401 });

export const Route = createFileRoute("/api/native/chats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const { requireUid, listChatsForUser, readChat } = await import("@/lib/chat.server");
        try {
          const uid = await requireUid(idToken);
          const chatId = new URL(request.url).searchParams.get("chatId");
          if (chatId) {
            const record = await readChat(uid, chatId);
            if (!record) return Response.json({ error: "Conversation not found." }, { status: 404 });
            return Response.json({ chat: record });
          }
          return Response.json({ chats: await listChatsForUser(uid) });
        } catch {
          return unauthorized();
        }
      },

      POST: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const body = (await request.json().catch(() => null)) as
          | { chatId?: unknown; messages?: unknown; title?: unknown }
          | null;
        const chatId = typeof body?.chatId === "string" ? body.chatId.trim() : "";
        if (!chatId || chatId.length > 120 || !Array.isArray(body?.messages)) {
          return Response.json({ error: "A conversation id and messages are required." }, { status: 400 });
        }
        const title =
          typeof body?.title === "string" && body.title.trim() ? body.title.trim().slice(0, 120) : undefined;

        const { requireUid, writeChat } = await import("@/lib/chat.server");
        try {
          const uid = await requireUid(idToken);
          const summary = await writeChat(uid, chatId, body.messages as unknown[], title);
          return Response.json({ chat: summary });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not save the conversation.";
          return Response.json({ error: message }, { status: 400 });
        }
      },

      DELETE: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const chatId = new URL(request.url).searchParams.get("chatId")?.trim();
        if (!chatId) return Response.json({ error: "A conversation id is required." }, { status: 400 });
        const { requireUid, removeChat } = await import("@/lib/chat.server");
        try {
          const uid = await requireUid(idToken);
          await removeChat(uid, chatId);
          return Response.json({ ok: true });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not delete the conversation.";
          return Response.json({ error: message }, { status: 400 });
        }
      },
    },
  },
});
