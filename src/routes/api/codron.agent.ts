/**
 * BQ-Codron agent endpoint (web and Android): a streaming, tool-using coding
 * agent that works inside the caller's own workspace. Token usage is billed
 * per step at the admin-configured BQ-Codron rates; compute time is prepaid by
 * the workspace layer before every tool call. The conversation and task state
 * are saved on the server so long tasks can continue in later segments
 * (autopilot) from any device or from the background runner.
 */
import { createFileRoute } from "@tanstack/react-router";
import { streamText, type UIMessage } from "ai";

const MAX_BODY = 2 * 1024 * 1024;
/** Steps per streamed segment; autopilot chains segments for long tasks. */
const MAX_STEPS = 40;
/** Keep a single segment well inside request limits. */
const MAX_SEGMENT_MS = 12 * 60_000;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Body = {
  messages?: UIMessage[];
  workspaceId?: string;
  requestId?: string;
  autopilot?: { enabled?: boolean; hours?: number; maxCredits?: number };
};

export const Route = createFileRoute("/api/codron/agent")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY)
          return json(413, { error: "too_large" });
        let body: Body;
        try {
          body = await request.json();
        } catch {
          return json(400, { error: "invalid_json" });
        }

        const idToken = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (idToken.length < 20)
          return json(401, {
            error: "SIGN_IN_REQUIRED",
            message: "Please sign in to use BQ-Codron.",
          });
        let uid: string;
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          uid = (await verifyIdToken(idToken)).uid;
        } catch {
          return json(401, {
            error: "SESSION_INVALID",
            message: "Your sign-in session expired. Please sign in again.",
          });
        }

        const workspaceId = String(body.workspaceId ?? "");
        const requestId =
          String(body.requestId ?? crypto.randomUUID())
            .replace(/[^A-Za-z0-9_-]/g, "")
            .slice(0, 64) || crypto.randomUUID();
        const messages = Array.isArray(body.messages) ? body.messages.slice(-40) : [];
        if (!messages.length) return json(400, { error: "no_messages" });

        const wsLib = await import("@/lib/codron-workspace.server");
        const session = await import("@/lib/codron-session.server");
        const agent = await import("@/lib/codron-agent.server");
        const { readCodronPricing } = await import("@/lib/codron-pricing.server");
        const { getBalance } = await import("@/lib/credits.server");
        const { getMainChatModel } = await import("@/lib/main-chat.server");
        const { CODRON_AGENT_SYSTEM } = await import("@/lib/codron-agent-prompt");

        // Opening the workspace verifies ownership and prepays compute time.
        try {
          await wsLib.openWorkspace(uid, workspaceId);
        } catch (error) {
          return json(400, {
            error: "workspace_unavailable",
            message: error instanceof Error ? error.message : "Workspace unavailable.",
          });
        }
        const pricing = await readCodronPricing();
        if (!pricing.items.agent_input_token.enabled || !pricing.items.agent_output_token.enabled) {
          return json(403, {
            error: "agent_disabled",
            message: "The BQ-Codron agent is temporarily unavailable.",
          });
        }
        const balance = await getBalance(uid);
        if (Number(balance.total ?? 0) < 2) {
          return json(402, {
            error: "INSUFFICIENT_CREDITS",
            message: "You need at least 2 credits to run BQ-Codron. Top up to continue.",
          });
        }

        const owner = `client:${requestId.slice(0, 12)}`;
        if (!(await session.acquireLease(workspaceId, uid, owner, 15))) {
          return json(409, {
            error: "AGENT_BUSY",
            message:
              "BQ-Codron is already working on this workspace. Its progress will appear shortly.",
          });
        }

        // Task state: a new user message (re)starts work; autopilot settings come with it.
        const last = messages[messages.length - 1];
        const lastText =
          last?.role === "user"
            ? last.parts
                .map((p) => (p.type === "text" ? p.text : ""))
                .join(" ")
                .trim()
            : "";
        const isContinue = lastText.startsWith("[autopilot]");
        const current = await session.readSession(uid, workspaceId);
        const ap = body.autopilot;
        const patch: Parameters<typeof session.patchSession>[2] = {
          status: "running",
          question: "",
          pendingAccount: null,
        };
        if (ap?.enabled && !isContinue) {
          const hours = Math.min(
            session.CODRON_MAX_AUTOPILOT_HOURS,
            Math.max(0.25, Number(ap.hours) || session.CODRON_DEFAULT_AUTOPILOT_HOURS),
          );
          Object.assign(patch, {
            autopilot: true,
            startedAt: new Date().toISOString(),
            deadline: new Date(Date.now() + hours * 3_600_000).toISOString(),
            maxCredits: Math.max(0, Math.min(1_000_000, Number(ap.maxCredits) || 0)),
            creditsUsed: 0,
            segments: 0,
            steps: 0,
            goal: lastText.slice(0, 500),
          });
        } else if (ap && ap.enabled === false && !isContinue) {
          Object.assign(patch, { autopilot: false });
        }
        if (isContinue) {
          const reason = session.autopilotStopReason({ ...current, status: "running" });
          if (reason) {
            await session.releaseLease(workspaceId, owner);
            await session.patchSession(workspaceId, uid, { status: reason });
            return json(409, {
              error: "AUTOPILOT_STOPPED",
              status: reason,
              message: "Autopilot has stopped for this task.",
            });
          }
        }
        await session.patchSession(workspaceId, uid, patch);

        const ctx = {
          uid,
          workspaceId,
          requestId,
          pricing,
          stop: { reason: null as string | null },
        };
        const tools = await agent.buildCodronTools(ctx);
        const { model } = getMainChatModel("normal", {
          modelId: "gpt-5.6-luna",
          useDedicatedKey: true,
        });
        const abort = new AbortController();
        request.signal?.addEventListener?.("abort", () => abort.abort());
        const autopilotOn = Boolean(patch.autopilot ?? current.autopilot);
        let n = 0;

        const finish = async (finalMessages: UIMessage[]) => {
          try {
            const after = await session.readSession(uid, workspaceId);
            const status = after.status === "running" && !after.autopilot ? "idle" : after.status;
            await session.patchSession(workspaceId, uid, {
              messages: finalMessages,
              status,
              segments: after.segments + 1,
            });
          } finally {
            await session.releaseLease(workspaceId, owner);
          }
        };

        const result = streamText({
          model,
          system: `${CODRON_AGENT_SYSTEM}\n\nWorkspace id: ${workspaceId}.${autopilotOn ? " Autopilot is ON: keep working through the plan until it is finished, without asking unless truly blocked." : ""}`,
          messages: await agent.modelMessages(messages, tools),
          tools,
          stopWhen: agent.stopConditions(ctx, MAX_STEPS, MAX_SEGMENT_MS),
          abortSignal: abort.signal,
          maxRetries: 1,
          onStepFinish: async (step) => {
            await agent.billStep(ctx, step, n++);
            if (ctx.stop.reason === "out_of_credits") abort.abort();
          },
        });
        return result.toUIMessageStreamResponse({
          originalMessages: messages,
          onEnd: async ({ messages: finalMessages }) => {
            await finish(finalMessages).catch(() => undefined);
          },
          onError: (error) => {
            void session.releaseLease(workspaceId, owner);
            const msg = error instanceof Error ? error.message : String(error);
            if (/abort/i.test(msg))
              return "BQ-Codron stopped. If you ran out of credits, top up and press Continue.";
            return "BQ-Codron hit an error. Please try again.";
          },
        });
      },
    },
  },
});
