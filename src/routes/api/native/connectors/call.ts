import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser, nativeError } from "@/lib/native-api.server";

/**
 * Runs one connected-service action for the Android app, directly on this
 * website backend (no Worker call). Permission checks, the read-only filter,
 * pricing and refunds live in `connector-call.server.ts`.
 */
export const Route = createFileRoute("/api/native/connectors/call")({
  server: {
    handlers: {
      POST: async ({ request }) => withNativeUser(request, async (user) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return nativeError("Invalid JSON body.", 400);
        }

        const payload = body as {
          connectorId?: string;
          toolkit?: string;
          action?: string;
          toolSlug?: string;
          params?: Record<string, unknown>;
          arguments?: Record<string, unknown>;
        };

        const rawToolkit = String(payload.toolkit || payload.connectorId || "").trim().toLowerCase();
        if (!/^[a-z0-9_]{1,64}$/.test(rawToolkit)) {
          return nativeError("A valid connectorId or toolkit is required.", 400);
        }

        const rawSlug = String(payload.toolSlug || payload.action || "").trim();
        if (!rawSlug) {
          return nativeError("action or toolSlug is required.", 400);
        }

        const { toolPrefix, runConnectorAction } = await import("@/lib/connector-call.server");
        const prefix = toolPrefix(rawToolkit);
        const slug = rawSlug.toUpperCase().startsWith(prefix) ? rawSlug.toUpperCase() : prefix + rawSlug.toUpperCase();
        if (!/^[A-Z0-9_]{1,100}$/.test(slug)) {
          return nativeError("Invalid action or tool slug format.", 400);
        }

        const rawArgs = payload.arguments ?? payload.params;
        const args = (rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : {}) as Record<string, unknown>;

        const { enforceRateLimit } = await import("@/lib/guard.server");
        await enforceRateLimit("connectors_native_call", user.uid, 10, 60_000);

        const result = await runConnectorAction({ uid: user.uid, toolkit: rawToolkit, toolSlug: slug, args });
        if (!result.ok) return nativeError(result.message, result.status);
        return Response.json({
          ok: true,
          connectorId: rawToolkit,
          action: slug,
          result: result.data,
          billingStatus: result.billingStatus,
          creditsCharged: result.creditsCharged,
        });
      }),
    },
  },
});
