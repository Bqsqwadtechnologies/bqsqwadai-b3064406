import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/diag")({
  server: {
    handlers: {
      GET: async () => {
        const out: Record<string, unknown> = {};
        try {
          const admin = await import("@/lib/firebase-admin.server");
          out.hasSecret = !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
          const token = await admin.getAccessToken();
          out.tokenOk = token.length > 20;
          out.doc = await admin.adminGetDoc("users/__diag__");
        } catch (e) {
          out.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        }
        return Response.json(out);
      },
    },
  },
});
