import { createFileRoute } from "@tanstack/react-router";

function bearer(request: Request): string {
  return (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

const unauthorized = () => Response.json({ error: "Sign in required." }, { status: 401 });

export const Route = createFileRoute("/api/native/secret-chats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const { requireUid } = await import("@/lib/chat.server");
        const { listSecretChats, readSecretChat } = await import("@/lib/secret-chats.server");
        try {
          const uid = await requireUid(idToken);
          const chatId = new URL(request.url).searchParams.get("chatId")?.trim();
          if (chatId) {
            const record = await readSecretChat(uid, chatId);
            if (!record) return Response.json({ error: "Secret chat not found." }, { status: 404 });
            return Response.json({ chat: { id: chatId, ...record } });
          }
          const chats = await listSecretChats(uid);
          return Response.json({ chats });
        } catch {
          return unauthorized();
        }
      },

      POST: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body) return Response.json({ error: "Ciphertext is required." }, { status: 400 });
        const { requireUid } = await import("@/lib/chat.server");
        const { assertCiphertextOnly, saveSecretChat } = await import("@/lib/secret-chats.server");
        try {
          const uid = await requireUid(idToken);
          const parsed = assertCiphertextOnly(body);
          const saved = await saveSecretChat(uid, parsed);
          return Response.json({ ok: true, chat: saved });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not save the secret chat.";
          const status = message === "Sign in required." ? 401 : 400;
          return Response.json({ error: message }, { status });
        }
      },

      DELETE: async ({ request }) => {
        const idToken = bearer(request);
        if (idToken.length < 20) return unauthorized();
        const chatId = new URL(request.url).searchParams.get("chatId")?.trim() ?? "";
        if (!chatId) return Response.json({ error: "A conversation id is required." }, { status: 400 });
        const { requireUid } = await import("@/lib/chat.server");
        const { removeSecretChat } = await import("@/lib/secret-chats.server");
        try {
          const uid = await requireUid(idToken);
          await removeSecretChat(uid, chatId);
          return Response.json({ ok: true });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not delete the secret chat.";
          return Response.json({ error: message }, { status: 400 });
        }
      },
    },
  },
});
