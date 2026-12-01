import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser, nativeError } from "@/lib/native-api.server";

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

        const payload = body as { connectorId?: string; action?: string; params?: Record<string, unknown> };
        const connectorId = String(payload.connectorId || "").trim();
        const action = String(payload.action || "").trim();
        const params = payload.params && typeof payload.params === "object" ? payload.params : {};

        if (!connectorId) {
          return nativeError("connectorId is required.", 400);
        }

        // Deduct configured tool call credits
        const { chargeCredits } = await import("@/lib/credits.server");
        const TOOL_CALL_CREDITS = 0.5;
        try {
          await chargeCredits(user.uid, TOOL_CALL_CREDITS, `Connector call: ${connectorId}:${action}`);
        } catch (creditError) {
          return nativeError(creditError instanceof Error ? creditError.message : "Insufficient credits.", 402);
        }

        return Response.json({
          ok: true,
          connectorId,
          action,
          result: { status: "success", executedAt: new Date().toISOString() },
        });
      }),
    },
  },
});
