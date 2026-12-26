/**
 * Team AI → BQ-Codron: the AI in a team chat can see the workspaces shared
 * with its team, check their progress and start tasks in them. A task runs in
 * the workspace's background runner (Autopilot), charged to the workspace
 * owner like any other BQ-Codron work, within the asking member's limits.
 */
import { tool, type ToolSet, type UIMessage } from "ai";
import { z } from "zod";
import type { VerifiedUser } from "@/lib/firebase-admin.server";

const DEFAULT_TEAM_TASK_HOURS = 2;

export async function startTeamWorkspaceTask(input: {
  user: VerifiedUser;
  memberName: string;
  teamName: string;
  workspaceId: string;
  task: string;
  hours?: number;
}) {
  const access = await import("@/lib/codron-access.server");
  const session = await import("@/lib/codron-session.server");
  const { getBalance } = await import("@/lib/credits.server");
  const a = await access.requireWorkspaceAccess(input.user, input.workspaceId, "chat");
  await access.assertWithinLimit(input.workspaceId, input.user.uid, a.ownerUid);
  if (Number((await getBalance(a.ownerUid)).total ?? 0) < 2)
    return {
      started: false,
      reason: "The workspace owner is out of credits, so the task can't start.",
    };
  const cur = await session.readSession(a.ownerUid, input.workspaceId);
  const busy =
    cur.status === "running" && (cur.autopilot || Date.parse(cur.leaseUntil || "") > Date.now());
  if (busy)
    return {
      started: false,
      reason: `BQ-Codron is already working in “${a.workspaceName}”${cur.goal ? ` on: ${cur.goal.slice(0, 120)}` : ""}. Try again when it finishes.`,
    };
  const task = input.task.trim().slice(0, 4000);
  if (task.length < 4) return { started: false, reason: "Describe the task in a sentence or two." };
  const hours = Math.min(
    session.CODRON_MAX_AUTOPILOT_HOURS,
    Math.max(0.25, input.hours ?? DEFAULT_TEAM_TASK_HOURS),
  );
  const msg: UIMessage = {
    id: crypto.randomUUID(),
    role: "user",
    parts: [
      {
        type: "text",
        text: `[From the ${input.teamName} team chat — ${input.memberName}] ${task}`,
      },
    ],
  };
  await session.patchSession(input.workspaceId, a.ownerUid, {
    messages: [...cur.messages, msg],
    status: "running",
    autopilot: true,
    startedAt: new Date().toISOString(),
    deadline: new Date(Date.now() + hours * 3_600_000).toISOString(),
    maxCredits: 0,
    creditsUsed: 0,
    computeCredits: 0,
    segments: 0,
    steps: 0,
    goal: task.slice(0, 500),
    question: "",
    pendingAccount: null,
    pendingSecret: null,
    suggestions: [],
    planPending: false,
    startedBy: input.user.uid,
    startedByName: input.memberName,
    statusLine: `Started from the ${input.teamName} team chat.`,
  });
  await access
    .logActivity(input.workspaceId, input.user, "team_task", `: “${task.slice(0, 80)}”`)
    .catch(() => undefined);
  return { started: true, workspace: a.workspaceName, hours };
}

export async function teamWorkspaceStatus(user: VerifiedUser, workspaceId: string) {
  const access = await import("@/lib/codron-access.server");
  const session = await import("@/lib/codron-session.server");
  const a = await access.requireWorkspaceAccess(user, workspaceId, "view");
  const s = await session.readSession(a.ownerUid, workspaceId);
  const pub = await import("@/lib/codron-publish.server")
    .then((p) => p.siteForWorkspace(a.ownerUid, workspaceId))
    .catch(() => null);
  return {
    workspace: a.workspaceName,
    status: s.status,
    goal: s.goal,
    statusLine: s.statusLine,
    question: s.question,
    todo: s.todo.slice(0, 12),
    startedBy: s.startedByName,
    publishedUrl: (pub as { url?: string } | null)?.url ?? "",
  };
}

/** Tools for the team AI, or null when no workspace is shared with the team. */
export async function teamCodronTools(input: {
  user: VerifiedUser;
  teamId: string;
  teamName: string;
  memberName: string;
}): Promise<{ tools: ToolSet; note: string } | null> {
  const access = await import("@/lib/codron-access.server");
  const list = await access.listTeamWorkspaces(input.teamId).catch(() => []);
  if (!list.length) return null;
  const find = (ref: string) => {
    const r = ref.trim().toLowerCase();
    return (
      list.find((w) => w.workspaceId === ref) ??
      list.find((w) => w.name.toLowerCase() === r) ??
      list.find((w) => w.name.toLowerCase().includes(r)) ??
      (list.length === 1 ? list[0] : undefined)
    );
  };
  const notFound = `I couldn't find that workspace. Shared with this team: ${list.map((w) => `“${w.name}”`).join(", ")}.`;
  const tools: ToolSet = {
    list_team_workspaces: tool({
      description:
        "List the BQ-Codron workspaces shared with this team and the team's role on each.",
      inputSchema: z.object({}),
      execute: async () => list.map((w) => ({ name: w.name, id: w.workspaceId, teamRole: w.role })),
    }),
    workspace_status: tool({
      description:
        "Check what BQ-Codron is doing in a team workspace: status, goal, plan and published link.",
      inputSchema: z.object({ workspace: z.string().describe("Workspace name or id") }),
      execute: async ({ workspace }) => {
        const w = find(workspace);
        if (!w) return notFound;
        try {
          return await teamWorkspaceStatus(input.user, w.workspaceId);
        } catch (e) {
          return e instanceof Error ? e.message : "Couldn't read that workspace.";
        }
      },
    }),
    start_workspace_task: tool({
      description:
        "Start a coding task in a team workspace. BQ-Codron then works on it by itself (Autopilot) and progress shows in the workspace. Only call this when the member clearly asked for work to be done in a workspace.",
      inputSchema: z.object({
        workspace: z.string().describe("Workspace name or id"),
        task: z.string().describe("Clear, complete description of what to build or change"),
        hours: z.number().min(0.25).max(24).optional().describe("Time limit, default 2 hours"),
      }),
      execute: async ({ workspace, task, hours }) => {
        const w = find(workspace);
        if (!w) return notFound;
        try {
          return await startTeamWorkspaceTask({
            user: input.user,
            memberName: input.memberName,
            teamName: input.teamName,
            workspaceId: w.workspaceId,
            task,
            hours,
          });
        } catch (e) {
          return {
            started: false,
            reason: e instanceof Error ? e.message : "Couldn't start the task.",
          };
        }
      },
    }),
  };
  const note = `BQ-Codron workspaces shared with this team: ${list
    .map((w) => `“${w.name}” (team role: ${w.role})`)
    .join(
      ", ",
    )}. When a member asks for code to be written, changed, fixed or published in one of them, call start_workspace_task with a complete task description, then tell them it has started and that progress appears in the workspace. Use workspace_status when they ask how it's going. Never claim work is finished unless workspace_status says so. Speak plainly; never show ids or tool names.`;
  return { tools, note };
}
