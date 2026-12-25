import { createFileRoute } from "@tanstack/react-router";
import { nativeError, withNativeUser } from "@/lib/native-api.server";

/**
 * Native AI Companion API for the Android app: `/api/native/companion/{path}`
 * mirrors the legacy Worker's `/companion/{path}` routes one to one, served by
 * `companion.server.ts` on this website backend.
 */
async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 64 * 1024) throw new Error("Request is too large.");
  if (!text) return {};
  const parsed = JSON.parse(text);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
}

async function handle(request: Request, splat: string): Promise<Response> {
  return withNativeUser(request, async (user) => {
    const c = await import("@/lib/companion.server");
    const path = splat.replace(/^\/+|\/+$/g, "");
    const method = request.method.toUpperCase();
    try {
      const run = async (): Promise<unknown> => {
        if (path === "catalog" && method === "GET") return c.companionCatalog(user);
        if (path === "profile" && method === "GET") return c.companionProfile(user.uid);
        if (path === "profile" && method === "PUT") return c.saveCompanionProfile(user.uid, await body(request));
        if (path === "history" && method === "GET") return c.companionHistory(user.uid);
        if (path === "history" && method === "DELETE") return c.clearCompanionHistory(user.uid);
        if (path === "settings" && method === "GET") return c.companionSettings(user.uid);
        if (path === "settings" && method === "PUT") return c.saveCompanionSettings(user.uid, await body(request));
        if (path === "checkins" && method === "GET") return c.companionCheckins(user.uid);
        if (path === "memory" && method === "GET") return c.companionMemory(user.uid);
        if (path === "memory" && method === "POST") return c.saveCompanionMemory(user.uid, await body(request));
        if (path === "chat" && method === "POST") {
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("companion_native_chat", user.uid, 30, 60_000);
          return c.companionChat(user.uid, await body(request));
        }
        if (path === "checkin" && method === "POST") {
          const { enforceRateLimit } = await import("@/lib/guard.server");
          await enforceRateLimit("companion_native_checkin", user.uid, 10, 60_000);
          return c.companionCheckin(user.uid, await body(request));
        }
        return null;
      };
      const result = await run();
      if (result === null) return nativeError("Unsupported Companion operation.", 404);
      return Response.json(result, { headers: { "cache-control": "private, no-store" } });
    } catch (error) {
      if (error instanceof c.CompanionError) {
        return Response.json({ error: error.code, message: error.message }, { status: error.status });
      }
      throw error;
    }
  });
}

export const Route = createFileRoute("/api/native/companion/$")({
  server: {
    handlers: {
      GET: async ({ request, params }) => handle(request, params._splat ?? ""),
      POST: async ({ request, params }) => handle(request, params._splat ?? ""),
      PUT: async ({ request, params }) => handle(request, params._splat ?? ""),
      DELETE: async ({ request, params }) => handle(request, params._splat ?? ""),
    },
  },
});
