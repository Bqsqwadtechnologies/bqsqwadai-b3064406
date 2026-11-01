/** Native Business AI playbook + integration API (shared with Android). */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/native/business-playbooks")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const workspaceId = url.searchParams.get("workspaceId") || "default";
        const idToken = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        if (idToken.length < 20) return Response.json({ error: "Sign in required." }, { status: 401 });
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          await verifyIdToken(idToken);
          const { PLAYBOOKS, listIntegrations } = await import("@/lib/business-playbooks.server");
          const { listAgents } = await import("@/lib/business-ai.server");
          const agents = await listAgents(workspaceId);
          const integrations = await listIntegrations(workspaceId);
          return Response.json({ playbooks: PLAYBOOKS, agents, integrations });
        } catch {
          return Response.json({ error: "Sign in required." }, { status: 401 });
        }
      },
      POST: async ({ request }) => {
        const idToken = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        if (idToken.length < 20) return Response.json({ error: "Sign in required." }, { status: 401 });
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          const user = await verifyIdToken(idToken);
          const body = (await request.json()) as Record<string, unknown>;
          const action = String(body.action || "");
          const workspaceId = String(body.workspaceId || "default");
          const origin = new URL(request.url).origin;

          if (action === "connect_mock_bank") {
            const { connectMockBank } = await import("@/lib/business-playbooks.server");
            const row = await connectMockBank(workspaceId, String(body.apiKey || "mock-key"));
            return Response.json({ integration: row });
          }
          if (action === "set_integration_active") {
            const { setIntegrationActive } = await import("@/lib/business-playbooks.server");
            await setIntegrationActive(workspaceId, String(body.integrationId || "mock_bank"), body.active !== false);
            return Response.json({ ok: true });
          }
          if (action === "save_agent") {
            const { saveAgent } = await import("@/lib/business-ai.server");
            const id = String(body.id || `agent_${Date.now()}`);
            await saveAgent(workspaceId, {
              id,
              name: String(body.name || "Support agent"),
              persona: typeof body.persona === "string" ? body.persona : undefined,
              greeting: typeof body.greeting === "string" ? body.greeting : undefined,
              modelKey: String(body.modelKey || "bq-7-star"),
              enabled: body.enabled !== false,
            });
            return Response.json({ ok: true, id });
          }
          if (action === "start_playbook") {
            const { startPlaybook } = await import("@/lib/business-playbooks.server");
            const run = await startPlaybook({
              workspaceId,
              agentId: String(body.agentId || "default"),
              playbookId: body.playbookId as never,
              baseUrl: origin,
              actorUid: user.uid,
            });
            return Response.json({ run });
          }
          if (action === "complete_after_verification") {
            const { completePlaybookAfterVerification } = await import("@/lib/business-playbooks.server");
            const run = await completePlaybookAfterVerification({
              workspaceId,
              runId: String(body.runId || ""),
            });
            return Response.json({ run });
          }
          return Response.json({ error: "Unknown action." }, { status: 400 });
        } catch (e) {
          return Response.json({ error: e instanceof Error ? e.message : "Request failed." }, { status: 500 });
        }
      },
    },
  },
});
