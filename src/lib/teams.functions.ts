import { spendCredits } from "./credits.server";
import { TEAM_MESSAGE_RATES } from "./team-message-pricing";
import { newId } from "./business.server";
/**
 * Team workspace — TanStack server functions (authenticated).
 * Member chat never invokes the model. Ask AI is a separate explicit call.
 */
import { createServerFn } from "@tanstack/react-start";
import { verifyIdToken } from "@/lib/firebase-admin.server";
import * as teams from "@/lib/teams.server";
import { ensureWhiteTeam } from "@/lib/seed-white-team.server";
import { messageInvokesAi, postTeamMemberMessage, runTeamAiTurn } from "@/lib/team-ai.server";
import type { TeamVisibility } from "@/lib/teams";

async function auth(idToken: string) {
  if (!idToken) throw new Error("Please sign in again.");
  return verifyIdToken(idToken);
}

export const teamCheckUsername = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  username: string;
}) => data).handler(async ({ data }) => {
  await auth(data.idToken);
  return teams.checkTeamUsername(data.username);
});

export const teamCreate = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  name: string;
  username: string;
  visibility?: TeamVisibility;
  description?: string;
  logoUrl?: string;
  themeColor?: "blue" | "indigo" | "violet" | "cyan";
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return teams.createTeam(user, {
    name: data.name,
    username: data.username,
    visibility: data.visibility,
    description: data.description,
    logoUrl: data.logoUrl,
    themeColor: data.themeColor,
  });
});

export const teamUpdateBranding = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  logoUrl?: string;
  themeColor?: "blue" | "indigo" | "violet" | "cyan";
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return teams.updateTeamBranding(user, data.teamId, { logoUrl: data.logoUrl, themeColor: data.themeColor });
});

export const teamSeedWhite = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string }) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return ensureWhiteTeam(user);
});

export const teamSearch = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken?: string;
  query: string;
}) => data).handler(async ({ data }) => {
  let uid: string | undefined;
  if (data.idToken) {
    try {
      uid = (await auth(data.idToken)).uid;
    } catch {
      /* public search allowed */
    }
  }
  return teams.searchTeams(data.query ?? "", uid);
});

export const teamJoin = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return teams.joinTeam(user, data.teamId);
});

export const teamApproveMember = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  targetUid: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  await teams.approveMember(user, data.teamId, data.targetUid);
  return { ok: true };
});

export const teamListMine = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string }) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return teams.listMyTeams(user);
});

export const teamGet = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId?: string;
  username?: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const team = data.teamId
    ? await teams.getTeam(data.teamId)
    : data.username
      ? await teams.getTeamByUsername(data.username)
      : null;
  if (!team) throw new Error("Team not found.");
  const member = await teams.getMember(team.id, user.uid);
  const balance = await teams.getTeamCreditBalance(team.id);
  // Per-line Team Chat text rate; voice notes and attachments are priced separately.
  const memberMessagePriceCredits = TEAM_MESSAGE_RATES.textLine;
  return { team, member, balance, memberMessagePriceCredits };
});

export const teamListMembers = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
}) => data).handler(async ({ data }) => {
  await auth(data.idToken);
  return teams.listMembers(data.teamId);
});

export const teamListProjects = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  await teams.requireTeamMember(user, data.teamId, "viewer");
  return teams.listProjects(data.teamId);
});

export const teamCreateProject = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  name: string;
  description?: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return teams.createProject(user, data.teamId, {
    name: data.name,
    description: data.description,
  });
});

export const teamListMessages = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  projectId: string;
  limit?: number;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  await teams.requireTeamMember(user, data.teamId, "viewer");
  return teams.listMessages(data.teamId, data.projectId, data.limit ?? 30);
});

/** Member-to-member message only. Never calls the model. */
export const teamPostMessage = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  projectId: string;
  text: string;
  attachments?: unknown;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const text = String(data.text ?? "").trim().slice(0, 20_000);
  const { calculateTeamMessagePrice, sanitizeTeamAttachments } = await import("./team-message-pricing");
  const attachments = sanitizeTeamAttachments(data.attachments, user.uid);
  if (!text && attachments.length === 0) throw new Error("Message cannot be empty.");
  // If the user @mentioned the AI, escalate to an AI turn instead.
  if (attachments.length === 0 && messageInvokesAi(text)) {
    const result = await runTeamAiTurn({
      user,
      teamId: data.teamId,
      projectId: data.projectId,
      text,
      storeUserMessage: true,
    });
    return { kind: "ai" as const, userText: text, ai: result.aiMsg, creditsCharged: result.creditsCharged };
  }
  const price = calculateTeamMessagePrice({ text, attachments });
  const requestId = newId();
  const msg = await postTeamMemberMessage(user, data.teamId, data.projectId, text, price, attachments);
  try {
    if (price > 0) {
      await spendCredits({
        uid: user.uid,
        feature: "team_member_message",
        credits: price,
        note: `Team member message (${data.teamId})`,
        requestId,
      });
    }
  } catch (error) {
    const { deleteTeamMemberMessage } = await import("./team-ai.server");
    await deleteTeamMemberMessage(user, data.teamId, data.projectId, msg.id).catch(() => {});
    throw error;
  }
  return { kind: "member" as const, message: msg, creditsCharged: price };
});

/** Explicit Ask AI — always invokes the model and may charge team credits. */
export const teamAskAi = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  projectId: string;
  text: string;
  billingSource?: "team" | "personal";
  mode?: "chat" | "codron" | "codon";
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const result = await runTeamAiTurn({
    user,
    teamId: data.teamId,
    projectId: data.projectId,
    text: data.text.trim(),
    storeUserMessage: true,
    billingSource: data.billingSource === "personal" ? "personal" : "team",
    mode: data.mode === "codron" || data.mode === "codon" ? data.mode : "chat",
  });
  return {
    kind: "ai" as const,
    ai: result.aiMsg,
    creditsCharged: result.creditsCharged,
  };
});

export const teamListMemory = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  await teams.requireTeamMember(user, data.teamId, "viewer");
  return teams.listTeamMemory(data.teamId);
});

export const teamAddMemory = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  title: string;
  text: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return teams.addTeamMemory(user, data.teamId, {
    title: data.title,
    text: data.text,
  });
});

export const teamSetMemberSpendLimit = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  targetUid: string;
  limitCredits: number | null;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  await teams.setTeamMemberSpendLimit(user, data.teamId, data.targetUid, data.limitCredits);
  return { ok: true };
});

export const teamUpdateMemory = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  memoryId: string;
  title: string;
  text: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  return teams.updateTeamMemory(user, data.teamId, data.memoryId, {
    title: data.title,
    text: data.text,
  });
});

export const teamDeleteMemory = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  memoryId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  await teams.deleteTeamMemory(user, data.teamId, data.memoryId);
  return { ok: true };
});


export const teamSetMemberRole = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  targetUid: string;
  role: "moderator" | "admin" | "member";
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { setTeamMemberRole } = await import("@/lib/teams.server");
  await setTeamMemberRole(user, data.teamId, data.targetUid, data.role);
  return { ok: true, role: data.role };
});


export const teamListTasks = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string; teamId: string }) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { listTeamTasks } = await import("@/lib/teams.server");
  const tasks = await listTeamTasks(user, data.teamId);
  return { tasks };
});

export const teamCreateTask = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  title: string;
  description?: string;
  assignedTo?: string;
  assignedToName?: string;
  priority?: "low" | "medium" | "high" | "urgent";
  projectId?: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { createTeamTask } = await import("@/lib/teams.server");
  const task = await createTeamTask(user, data.teamId, data);
  return { ok: true, task };
});

export const teamUpdateTask = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  taskId: string;
  updates: {
    title?: string;
    description?: string;
    assignedTo?: string;
    assignedToName?: string;
    priority?: "low" | "medium" | "high" | "urgent";
    status?: "todo" | "in_progress" | "done";
  };
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { updateTeamTask } = await import("@/lib/teams.server");
  await updateTeamTask(user, data.teamId, data.taskId, data.updates);
  return { ok: true };
});

export const teamDeleteTask = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  taskId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { deleteTeamTask } = await import("@/lib/teams.server");
  await deleteTeamTask(user, data.teamId, data.taskId);
  return { ok: true };
});

export const teamTopupCredits = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  amount: number;
  paymentReference?: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { topupTeamCreditPool } = await import("@/lib/teams.server");
  const balance = await topupTeamCreditPool(user, data.teamId, data.amount, data.paymentReference);
  return { ok: true, balance };
});


export const teamStartCreditCheckout = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string; teamId: string; packId: string; origin: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  let origin = "https://bqsqwadai.com";
  try {
    const u = new URL(data.origin);
    if (["bqsqwadai.com", "www.bqsqwadai.com", "localhost"].includes(u.hostname) || u.hostname.endsWith(".lovable.app")) origin = u.origin;
  } catch { /* keep default */ }
  const { startTeamCreditCheckout } = await import("@/lib/teams.server");
  return startTeamCreditCheckout(user, data.teamId, data.packId, origin);
});

export const teamConfirmCreditCheckout = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string; teamId: string; reference: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { confirmTeamCreditCheckout } = await import("@/lib/teams.server");
  return confirmTeamCreditCheckout(user, data.teamId, data.reference);
});

export const teamListPlans = createServerFn({ method: "POST" }).inputValidator((data: { idToken: string; teamId: string }) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { listTeamPlans } = await import("@/lib/teams.server");
  const plans = await listTeamPlans(user, data.teamId);
  return { plans };
});

export const teamCreatePlan = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  title: string;
  details: string;
  status?: "draft" | "review" | "ready";
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { createTeamPlan } = await import("@/lib/teams.server");
  const plan = await createTeamPlan(user, data.teamId, data);
  return { ok: true, plan };
});

export const teamApprovePlan = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  planId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { approveTeamPlan } = await import("@/lib/teams.server");
  const plan = await approveTeamPlan(user, data.teamId, data.planId);
  return { ok: true, plan };
});

export const teamUpdatePlan = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  planId: string;
  updates: {
    title?: string;
    details?: string;
    status?: "draft" | "review" | "approved" | "ready" | "activated" | "completed";
  };
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { updateTeamPlan } = await import("@/lib/teams.server");
  await updateTeamPlan(user, data.teamId, data.planId, data.updates);
  return { ok: true };
});

export const teamDeletePlan = createServerFn({ method: "POST" }).inputValidator((data: {
  idToken: string;
  teamId: string;
  planId: string;
}) => data).handler(async ({ data }) => {
  const user = await auth(data.idToken);
  const { deleteTeamPlan } = await import("@/lib/teams.server");
  await deleteTeamPlan(user, data.teamId, data.planId);
  return { ok: true };
});

