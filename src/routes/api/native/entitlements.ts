/**
 * GET /api/native/entitlements — all active plans for the signed-in user (Prompt I).
 * Shape matches Android WorkspaceAccessGate items[].
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/native/entitlements")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const idToken = (request.headers.get("authorization") ?? "")
          .replace(/^Bearer\s+/i, "")
          .trim();
        if (idToken.length < 20) {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          const user = await verifyIdToken(idToken);
          const { listEntitlements } = await import("@/lib/entitlements.server");
          const payload = await listEntitlements(user.uid);
          return Response.json({
            items: payload.items.map((p) => ({
              planId: p.planId,
              module: p.module,
              state: p.state,
              expiresAt: p.expiresAt,
              includedFeatures: p.includedFeatures,
              source: p.source,
            })),
            adminPlanTest: payload.adminPlanTest,
            updatedAt: payload.updatedAt,
          });
        } catch {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }
      },
    },
  },
});
