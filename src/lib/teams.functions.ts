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

export const teamCreate = createServerFn("POST", async (data: {
  idToken: string;
  name: string;
  username: string;
  visibility?: TeamVisibility;
  description?: string;
}) => {
  const user = await auth(data.idToken);
  return teams.createTeam(user, {
    name: data.name,
    username: data.username,
    visibility: data.visibility,
    description: data.description,
  });
});

export const teamSeedWhite = createServerFn("POST", async (data: { idToken: string }) => {
  const user = await auth(data.idToken);
  return ensureWhiteTeam(user);
});

export const teamSearch = createServerFn("POST", async (data: {
  idToken?: string;
  query: string;
}) => {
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

export const teamJoin = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
}) => {
  const user = await auth(data.idToken);
  return teams.joinTeam(user, data.teamId);
});

export const teamApproveMember = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  targetUid: string;
}) => {
  const user = await auth(data.idToken);
  await teams.approveMember(user, data.teamId, data.targetUid);
  return { ok: true };
});

export const teamListMine = createServerFn("POST", async (data: { idToken: string }) => {
  const user = await auth(data.idToken);
  return teams.listMyTeams(user);
});

export const teamGet = createServerFn("POST", async (data: {
  idToken: string;
  teamId?: string;
  username?: string;
}) => {
  const user = await auth(data.idToken);
  const team = data.teamId
    ? await teams.getTeam(data.teamId)
    : data.username
      ? await teams.getTeamByUsername(data.username)
      : null;
  if (!team) throw new Error("Team not found.");
  const member = await teams.getMember(team.id, user.uid);
  const balance = await teams.getTeamCreditBalance(team.id);
  return { team, member, balance };
});

export const teamListMembers = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
}) => {
  await auth(data.idToken);
  return teams.listMembers(data.teamId);
});

export const teamListProjects = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
}) => {
  const user = await auth(data.idToken);
  await teams.requireTeamMember(user, data.teamId, "viewer");
  return teams.listProjects(data.teamId);
});

export const teamCreateProject = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  name: string;
  description?: string;
}) => {
  const user = await auth(data.idToken);
  return teams.createProject(user, data.teamId, {
    name: data.name,
    description: data.description,
  });
});

export const teamListMessages = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  projectId: string;
  limit?: number;
}) => {
  const user = await auth(data.idToken);
  await teams.requireTeamMember(user, data.teamId, "viewer");
  return teams.listMessages(data.teamId, data.projectId, data.limit ?? 30);
});

/** Member-to-member message only. Never calls the model. */
export const teamPostMessage = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  projectId: string;
  text: string;
}) => {
  const user = await auth(data.idToken);
  const text = data.text.trim();
  // If the user @mentioned the AI, escalate to an AI turn instead.
  if (messageInvokesAi(text)) {
    const result = await runTeamAiTurn({
      user,
      teamId: data.teamId,
      projectId: data.projectId,
      text,
      storeUserMessage: true,
    });
    return { kind: "ai" as const, userText: text, ai: result.aiMsg, creditsCharged: result.creditsCharged };
  }
  const msg = await postTeamMemberMessage(user, data.teamId, data.projectId, text);
  return { kind: "member" as const, message: msg };
});

/** Explicit Ask AI — always invokes the model and may charge team credits. */
export const teamAskAi = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  projectId: string;
  text: string;
}) => {
  const user = await auth(data.idToken);
  const result = await runTeamAiTurn({
    user,
    teamId: data.teamId,
    projectId: data.projectId,
    text: data.text.trim(),
    storeUserMessage: true,
  });
  return {
    kind: "ai" as const,
    ai: result.aiMsg,
    creditsCharged: result.creditsCharged,
  };
});

export const teamListMemory = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
}) => {
  const user = await auth(data.idToken);
  await teams.requireTeamMember(user, data.teamId, "viewer");
  return teams.listTeamMemory(data.teamId);
});

export const teamAddMemory = createServerFn("POST", async (data: {
  idToken: string;
  teamId: string;
  title: string;
  text: string;
}) => {
  const user = await auth(data.idToken);
  return teams.addTeamMemory(user, data.teamId, {
    title: data.title,
    text: data.text,
  });
});
