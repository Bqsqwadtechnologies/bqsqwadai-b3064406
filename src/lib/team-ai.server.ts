/**
 * Team AI turn: build roster-aware prompt context, gate on team credits,
 * post the AI message, and debit the team pool only.
 *
 * Full provider streaming reuses the main-chat orchestrator when wired;
 * this module owns team-specific settlement and membership checks.
 */
import type { VerifiedUser } from "@/lib/firebase-admin.server";
import {
  debitTeamCredits,
  ensureTeamHasCredits,
  listMembers,
  listTeamMemory,
  postAiMessage,
  postMessage,
  requireTeamMember,
  type /* re-export path */
} from "@/lib/teams.server";
import { notifyTeamLowCredits } from "@/lib/team-notify.server";

export async function teamUserMessageAndContext(
  user: VerifiedUser,
  teamId: string,
  projectId: string,
  text: string,
) {
  const { team, member } = await requireTeamMember(user, teamId, "member");

  // Fail closed on team credits before any provider call.
  try {
    await ensureTeamHasCredits(teamId);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "This team has no credits. Ask an admin to add credits, or continue in your personal chat.";
    // Still store the user message so history is coherent.
    await postMessage(user, teamId, projectId, { text });
    await postAiMessage(teamId, projectId, { text: message });
    const admins = (await listMembers(teamId)).filter(
      (m) => m.role === "owner" || m.role === "admin",
    );
    void notifyTeamLowCredits(
      admins.map((a) => a.uid),
      team.name,
      team.username,
    );
    throw error;
  }

  const userMsg = await postMessage(user, teamId, projectId, { text });
  const members = await listMembers(teamId);
  const memory = await listTeamMemory(teamId);

  const roster = members
    .filter((m) => m.status === "active")
    .map((m) => `${m.displayName} (${m.role})`)
    .join(", ");

  const memoryBlock = memory
    .slice(0, 12)
    .map((m) => `- ${m.title}: ${m.text.slice(0, 400)}`)
    .join("\n");

  const systemAddon = [
    `You are BQ Sqwad AI in a team workspace named "${team.name}".`,
    `Active members: ${roster || "none listed"}.`,
    `Address people by name when relevant. Plan together with the group.`,
    memoryBlock ? `Team memory:\n${memoryBlock}` : "",
    `Current speaker: ${member.displayName}.`,
  ]
    .filter(Boolean)
    .join("\n");

  return { team, member, userMsg, systemAddon };
}

/**
 * After the provider returns a completed reply, persist it and settle team credits.
 * creditsCharged must come from the shared token settlement path (never a flat 1).
 */
export async function settleTeamAiReply(input: {
  teamId: string;
  projectId: string;
  uid: string;
  requestId: string;
  text: string;
  creditsCharged: number;
  tokenUsage?: {
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
  };
  sources?: Array<{ title: string; url: string; domain?: string }>;
}) {
  const aiMsg = await postAiMessage(input.teamId, input.projectId, {
    text: input.text,
    tokenUsage: input.tokenUsage,
    credits: input.creditsCharged,
    sources: input.sources,
  });

  if (input.creditsCharged > 0) {
    await debitTeamCredits(input.teamId, input.creditsCharged, {
      uid: input.uid,
      requestId: input.requestId,
    });
  }

  return aiMsg;
}
