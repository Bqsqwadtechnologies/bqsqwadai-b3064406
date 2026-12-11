/**
 * Native BQ-Codron API for the Android app. Same checks, billing and data as
 * the website: it forwards to the website's server functions with the
 * caller's Firebase ID token. The agent itself streams from /api/codron/agent.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/native/codron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const idToken = (request.headers.get("authorization") ?? "")
          .replace(/^Bearer\s+/i, "")
          .trim();
        if (idToken.length < 20)
          return Response.json({ error: "Sign in required." }, { status: 401 });
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ error: "Invalid request." }, { status: 400 });
        }
        const op = String(body.op ?? "");
        const fns = await import("@/lib/codron.functions");
        try {
          const data = { ...body, idToken } as never;
          switch (op) {
            case "pricing":
              return Response.json(await fns.codronGetPricing());
            case "list":
              return Response.json({ workspaces: await fns.codronListWorkspaces({ data }) });
            case "create":
              // codronCreateWorkspace already returns { workspace }; do not wrap it again.
              return Response.json(await fns.codronCreateWorkspace({ data }));
            case "action":
              return Response.json((await fns.codronWorkspaceAction({ data })) ?? {});
            case "session":
              return Response.json((await fns.codronSession({ data })) ?? {});
            case "account_catalog": {
              const { CODRON_ACCOUNT_SERVICES } = await import("@/lib/codron-accounts");
              return Response.json({ services: CODRON_ACCOUNT_SERVICES });
            }
            case "accounts":
              return Response.json((await fns.codronAccounts({ data })) ?? {});
            default:
              return Response.json({ error: "Unknown operation." }, { status: 400 });
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed.";
          const status = /sign in|token|auth/i.test(message)
            ? 401
            : /not found/i.test(message)
              ? 404
              : 400;
          return Response.json({ error: message.slice(0, 400) }, { status });
        }
      },
    },
  },
});
