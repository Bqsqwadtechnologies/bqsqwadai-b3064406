/**
 * Native Assistant Memory for the Android app (same aiMemories records the
 * website uses).
 *
 * GET  /api/native/memory → { enabled, entries }
 * POST /api/native/memory → { action: "add" | "update" | "delete" | "toggle" | "clear", ... }
 */
import { createFileRoute } from "@tanstack/react-router";
import { nativeError, withNativeUser } from "@/lib/native-api.server";
import { readNativeJson, str } from "@/lib/native-body.server";

async function memoryEnabled(uid: string): Promise<boolean> {
  const { adminGetDoc } = await import("@/lib/firebase-admin.server");
  const profile = await adminGetDoc(`users/${uid}`);
  return profile?.memoryEnabled === true;
}

export const Route = createFileRoute("/api/native/memory")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const memory = await import("@/lib/memory.server");
          const [enabled, entries] = await Promise.all([memoryEnabled(user.uid), memory.listMemories(user.uid)]);
          return Response.json({ enabled, entries, categories: memory.MEMORY_CATEGORIES });
        }),
      POST: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const body = await readNativeJson(request);
          if (!body) return nativeError("Invalid JSON body.", 400);
          const memory = await import("@/lib/memory.server");
          const action = str(body.action, 20);
          switch (action) {
            case "add":
            case "update": {
              if (!(await memoryEnabled(user.uid))) {
                return nativeError("Turn on Assistant Memory in Settings before adding or editing memories.", 409);
              }
              const id = str(body.id, 80) || undefined;
              if (action === "update" && !id) return nativeError("Memory ID is required.", 400);
              const entry = await memory.saveMemory(user.uid, {
                id,
                category: str(body.category, 40) || undefined,
                key: str(body.key, 120),
                value: str(body.value, 1000),
                pinned: body.pinned === true,
                source: "user",
              });
              return Response.json({ ok: true, entry });
            }
            case "delete": {
              const id = str(body.id, 80);
              if (!id) return nativeError("Memory ID is required.", 400);
              await memory.deleteMemory(user.uid, id);
              return Response.json({ ok: true });
            }
            case "toggle": {
              if (typeof body.enabled !== "boolean") return nativeError("enabled must be true or false.", 400);
              const { adminSetDoc } = await import("@/lib/firebase-admin.server");
              await adminSetDoc(`users/${user.uid}`, { memoryEnabled: body.enabled, updatedAt: new Date().toISOString() });
              const { invalidateChatContext } = await import("@/lib/chat-context.server");
              invalidateChatContext(user.uid);
              return Response.json({ ok: true, enabled: body.enabled });
            }
            case "clear": {
              const removed = await memory.clearMemories(user.uid);
              return Response.json({ ok: true, removed });
            }
            default:
              return nativeError("Unknown memory action.", 400);
          }
        }),
    },
  },
});
