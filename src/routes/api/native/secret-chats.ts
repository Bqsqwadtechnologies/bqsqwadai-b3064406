import { createFileRoute } from "@tanstack/react-router";

function bearer(request: Request): string {
  return (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

const unauthorized = () => Response.json({ error: "Sign in required." }, { status: 401 });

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
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("secret_chat_read", uid, 60, 60_000);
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
        let body: Record<string, unknown> | null;
        try {
          const parsed = await readJsonLimited(request, 2_000_000);
          body = parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : null;
        } catch (error) {
          return Response.json(
            { error: error instanceof RangeError ? "Ciphertext is too large." : "Invalid ciphertext request." },
            { status: error instanceof RangeError ? 413 : 400 },
          );
        }
        if (!body) return Response.json({ error: "Ciphertext is required." }, { status: 400 });
        const { requireUid } = await import("@/lib/chat.server");
        const { assertCiphertextOnly, saveSecretChat } = await import("@/lib/secret-chats.server");
        try {
          const uid = await requireUid(idToken);
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("secret_chat_save", uid, 10, 60_000);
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
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("secret_chat_delete", uid, 20, 60_000);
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
