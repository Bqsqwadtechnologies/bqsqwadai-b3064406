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

/** Room for a couple of screenshots or design images attached to a message. */
const MAX_BODY = 8 * 1024 * 1024;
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
  /** "plan" inspects and proposes a plan only; "build" (default) makes the changes. */
  mode?: "plan" | "build";
  /** Set by the Publish button: allows the agent to publish in this message. */
  publish?: boolean;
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
        let actor: import("@/lib/firebase-admin.server").VerifiedUser;
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          actor = await verifyIdToken(idToken);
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

        // Shared workspaces: the caller needs a role that can chat; the work then
        // runs as the owner (owner's files and credits), within the caller's monthly limit.
        const accessLib = await import("@/lib/codron-access.server");
        let access: import("@/lib/codron-access.server").CodronAccess;
        try {
          access = await accessLib.requireWorkspaceAccess(actor, workspaceId, "chat");
          await accessLib.assertWithinLimit(workspaceId, actor.uid, access.ownerUid);
        } catch (error) {
          const { friendlyCodronMessage } = await import("@/lib/codron-errors");
          return json(403, { error: "no_access", message: friendlyCodronMessage(error) });
        }
        const uid = access.ownerUid;
        const shared = actor.uid !== uid;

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
            message: shared
              ? "The workspace owner is out of credits. Ask them to top up to continue."
              : "You need at least 2 credits to run BQ-Codron. Top up to continue.",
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
          pendingSecret: null,
          suggestions: [],
          planPending: false,
        };
        // A task only starts fresh when there is no ongoing autopilot task.
        // Answering a question, connecting an account or pressing Continue keeps
        // the task's usage, step count and deadline.
        const isNewTask =
          !current.autopilot || ["idle", "done", "stopped", "error"].includes(current.status);
        const requestedBudget = Math.max(0, Math.min(1_000_000, Number(ap?.maxCredits) || 0));
        const hours = Math.min(
          session.CODRON_MAX_AUTOPILOT_HOURS,
          Math.max(0.25, Number(ap?.hours) || session.CODRON_DEFAULT_AUTOPILOT_HOURS),
        );
        if (ap?.enabled && !isContinue && isNewTask) {
          Object.assign(patch, {
            autopilot: true,
            startedAt: new Date().toISOString(),
            deadline: new Date(Date.now() + hours * 3_600_000).toISOString(),
            maxCredits: requestedBudget,
            creditsUsed: 0,
            computeCredits: 0,
            segments: 0,
            steps: 0,
            goal: lastText.slice(0, 500),
            // The background runner keeps this person's role and monthly limit.
            startedBy: actor.uid,
            startedByName: (actor.name || actor.email || "").slice(0, 80),
          });
        } else if (ap && ap.enabled === false && !isContinue) {
          Object.assign(patch, { autopilot: false });
        }
        // Resuming an ongoing task (reply, account connected, or Continue).
        if (current.autopilot && !isNewTask && (isContinue || ap?.enabled)) {
          if (requestedBudget > current.maxCredits) patch.maxCredits = requestedBudget;
          const limit = Number(patch.maxCredits ?? current.maxCredits);
          if (limit > 0 && current.creditsUsed >= limit) {
            // Continue after the limit: give 25 more credits of headroom.
            patch.maxCredits = Math.round((current.creditsUsed + 25) * 100) / 100;
          }
          if (current.deadline && Date.parse(current.deadline) <= Date.now()) {
            patch.deadline = new Date(Date.now() + hours * 3_600_000).toISOString();
          }
        }
        if (isContinue) {
          const reason = session.autopilotStopReason({
            ...current,
            status: "running",
            maxCredits: Number(patch.maxCredits ?? current.maxCredits),
            deadline: String(patch.deadline ?? current.deadline),
          });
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

        const abort = new AbortController();
        request.signal?.addEventListener?.("abort", () => abort.abort());
        const autopilotOn = Boolean(patch.autopilot ?? current.autopilot);
        const extrasLib = await import("@/lib/codron-extras");
        const planOnly = body.mode === "plan" && !autopilotOn && !isContinue;
        const allowPublish = body.publish === true || extrasLib.isPublishIntent(lastText);
        if (planOnly) await session.patchSession(workspaceId, uid, { planPending: true });
        // Two-way Git sync: bring in anything pushed to the linked repository first.
        const gitSync = await import("@/lib/codron-gitsync.server");
        if (!planOnly) await gitSync.pullBeforeTask(uid, workspaceId);
        const extrasServer = await import("@/lib/codron-extras.server");
        const [projectSettings, secretList] = await Promise.all([
          extrasServer.readProjectSettings(uid, workspaceId).catch(() => null),
          extrasServer.listSecrets(uid, workspaceId).catch(() => []),
        ]);
        const settingsNote = projectSettings
          ? extrasLib.settingsPrompt(
              projectSettings,
              secretList.map((x) => x.name),
            )
          : "";
        if (shared && !isContinue)
          void accessLib
            .logActivity(
              workspaceId,
              actor,
              "task_started",
              lastText ? `: “${lastText.slice(0, 80)}”` : "",
            )
            .catch(() => undefined);
        const ctx: import("@/lib/codron-agent.server").CodronAgentContext = {
          uid,
          actorUid: actor.uid,
          actorRole: access.role,
          workspaceId,
          requestId,
          pricing,
          stop: { reason: null },
          abort,
          planOnly,
          allowPublish,
          idToken,
          deadline: autopilotOn
            ? String(patch.deadline ?? current.deadline ?? "") || undefined
            : undefined,
        };
        const tools = await agent.buildCodronTools(ctx);
        const { model } = getMainChatModel("normal", {
          modelId: "gpt-5.6-luna",
          useDedicatedKey: true,
        });
        let n = 0;
        const unwatch = agent.watchTask(ctx);

        const finish = async (finalMessages: UIMessage[]) => {
          unwatch();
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
          // Two-way Git sync: push what this task changed (never blocks or fails the task).
          if (!planOnly) void gitSync.autoSyncAfterTask(uid, workspaceId);
        };

        const result = streamText({
          model,
          system: `${CODRON_AGENT_SYSTEM}\n\nWorkspace id: ${workspaceId}.${autopilotOn ? " Autopilot is ON: keep working through the plan until it is finished, without asking unless truly blocked." : ""}${allowPublish ? "\n\nThe user asked to publish in this message: build, verify, then call publish_site." : ""}${settingsNote}${planOnly ? `\n\n${extrasLib.CODRON_PLAN_MODE_NOTE}` : ""}`,
          messages: await agent.modelMessages(messages, tools),
          tools,
          stopWhen: agent.stopConditions(ctx, MAX_STEPS, MAX_SEGMENT_MS),
          abortSignal: abort.signal,
          maxRetries: 1,
          onStepFinish: async (step) => {
            await agent.billStep(ctx, step, n++);
          },
        });
        return result.toUIMessageStreamResponse({
          originalMessages: messages,
          onEnd: async ({ messages: finalMessages }) => {
            await finish(finalMessages).catch(() => undefined);
          },
          onError: (error) => {
            unwatch();
            void session.releaseLease(workspaceId, owner);
            const msg = error instanceof Error ? error.message : String(error);
            if (ctx.stop.reason === "stopped") return "BQ-Codron stopped.";
            if (ctx.stop.reason === "budget_reached")
              return "BQ-Codron paused: task credit limit reached. Press Continue to add more.";
            if (ctx.stop.reason === "time_up") return "BQ-Codron paused: time limit reached.";
            if (ctx.stop.reason === "out_of_credits" || /abort/i.test(msg))
              return "BQ-Codron stopped. If you ran out of credits, top up and press Continue.";
            return "BQ-Codron hit an error. Please try again.";
          },
        });
      },
    },
  },
});
