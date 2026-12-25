/**
 * One send path for Team Chat member messages, shared by the website server
 * function and the Android `/api/native/teams/messages` endpoint.
 *
 * Billing order: the team credit pool pays first (respecting the member's
 * monthly team spending limit). If the pool is empty, unallocated or the
 * member's limit is reached, the member's personal credits pay instead.
 * Every movement is written to creditTransactions. If neither source can pay,
 * the message is removed again and the error is returned.
 */
import type { VerifiedUser } from "@/lib/firebase-admin.server";
import { calculateTeamMessagePrice, sanitizeTeamAttachments } from "@/lib/team-message-pricing";
import { messageInvokesAi, postTeamMemberMessage, runTeamAiTurn, deleteTeamMemberMessage } from "@/lib/team-ai.server";
import { debitTeamCredits, TeamAccessError } from "@/lib/teams.server";
import { recordTeamPoolSpend, spendCredits } from "@/lib/credits.server";
import { newId } from "@/lib/business.server";

export type TeamMessageBillingSource = "team" | "personal" | "none";

export async function chargeTeamMessage(input: {
  user: VerifiedUser;
  teamId: string;
  credits: number;
  requestId: string;
  feature?: string;
}): Promise<TeamMessageBillingSource> {
  const feature = input.feature ?? "team_member_message";
  if (!(input.credits > 0)) return "none";
  try {
    const teamBalanceAfter = await debitTeamCredits(input.teamId, input.credits, {
      uid: input.user.uid,
      requestId: input.requestId,
    });
    await recordTeamPoolSpend({
      uid: input.user.uid,
      teamId: input.teamId,
      feature,
      credits: input.credits,
      teamBalanceAfter,
      requestId: input.requestId,
      note: `Team member message (${input.teamId})`,
    }).catch((error) => console.error("team ledger write failed", error));
    return "team";
  } catch (error) {
    if (!(error instanceof TeamAccessError)) throw error;
  }
  await spendCredits({
    uid: input.user.uid,
    feature,
    credits: input.credits,
    note: `Team member message (${input.teamId}) — personal credits`,
    requestId: input.requestId,
  });
  return "personal";
}

export async function sendTeamMemberMessage(
  user: VerifiedUser,
  input: { teamId: string; projectId: string; text?: unknown; attachments?: unknown },
) {
  const teamId = String(input.teamId ?? "").trim();
  const projectId = String(input.projectId ?? "").trim();
  if (!teamId) throw new Error("Team ID is required.");
  if (!projectId) throw new Error("Channel ID is required.");
  const text = String(input.text ?? "").trim().slice(0, 20_000);
  const attachments = sanitizeTeamAttachments(input.attachments, user.uid);
  if (!text && attachments.length === 0) throw new Error("Message cannot be empty.");

  if (attachments.length === 0 && messageInvokesAi(text)) {
    const result = await runTeamAiTurn({ user, teamId, projectId, text, storeUserMessage: true });
    return { kind: "ai" as const, userText: text, ai: result.aiMsg, creditsCharged: result.creditsCharged };
  }

  const price = calculateTeamMessagePrice({ text, attachments });
  const requestId = newId();
  const message = await postTeamMemberMessage(user, teamId, projectId, text, price, attachments);
  let billingSource: TeamMessageBillingSource = "none";
  try {
    billingSource = await chargeTeamMessage({ user, teamId, credits: price, requestId });
  } catch (error) {
    await deleteTeamMemberMessage(user, teamId, projectId, message.id).catch(() => {});
    throw error;
  }
  return { kind: "member" as const, message, creditsCharged: price, billingSource };
}
