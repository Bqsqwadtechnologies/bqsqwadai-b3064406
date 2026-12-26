/**
 * Team AI is opt-in per message.
 *
 * Members chat with each other freely (no stream, no credit charge).
 * The AI only runs when the sender explicitly asks it (invokeAi=true),
 * e.g. via the "Ask AI" control or an @ai / @bq mention.
 * Credits are taken only from the team pool for actual AI work.
 */
import { generateText, stepCountIs } from "ai";
import type { TeamMessage } from "@/lib/teams";
import { adminDeleteDoc, type VerifiedUser } from "@/lib/firebase-admin.server";
import { getMainChatModel } from "@/lib/main-chat.server";
import {
  debitTeamCredits,
  ensureTeamHasCredits,
  listMembers,
  listMessages,
  listTeamMemory,
  postAiMessage,
  postMessage,
  requireTeamMember,
} from "@/lib/teams.server";
import { notifyTeamLowCredits } from "@/lib/team-notify.server";
import { newId } from "@/lib/business.server";
import { spendCredits } from "@/lib/credits.server";

/** True when the text is clearly directed at the AI. */
export function messageInvokesAi(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  // Explicit mention patterns
  if (/(^|\s)@(ai|bq|bqsqwad|assistant|codron|codon)/i.test(t)) return true;
  if (/^\s*(ai|bq|codron|codon)\s*[:，,]/i.test(t)) return true;
  if (/(hey|hi|hello)\s+(ai|bq|bq\s*sqwad|codron|codon)/i.test(t)) return true;
  return false;
}

export async function deleteTeamMemberMessage(
  user: VerifiedUser,
  teamId: string,
  projectId: string,
  messageId: string,
) {
  await requireTeamMember(user, teamId, "member");
  await adminDeleteDoc(`teams/${teamId}/projects/${projectId}/messages/${messageId}`);
}

export async function postTeamMemberMessage(
  user: VerifiedUser,
  teamId: string,
  projectId: string,
  text: string,
  creditsCharged = 0,
  attachments: TeamMessage["attachments"] = [],
) {
  await requireTeamMember(user, teamId, "member");
  // Member chat never invokes AI. It is billed at the exact Team Chat rates
  // (per line / per voice-note length / per attachment), recorded separately
  // from team-pool AI usage.
  return postMessage(user, teamId, projectId, { text, creditsCharged, attachments });
}

/**
 * Explicit AI turn. Only call this when the user asked the AI.
 * Bills the team credit pool from measured token usage.
 * When mode === "codron", routes through GPT 5.6 Luna with configured autonomous coding instructions.
 */
export async function runTeamAiTurn(input: {
  user: VerifiedUser;
  teamId: string;
  projectId: string;
  text: string;
  /** When true, also store the user message first. */
  storeUserMessage?: boolean;
  billingSource?: "team" | "personal";
  mode?: "chat" | "codron" | "codon";
}) {
  const { user, teamId, projectId, text } = input;
  const { team, member } = await requireTeamMember(user, teamId, "member");

  const isCodron = input.mode === "codron" || input.mode === "codon";
  const targetModelId = isCodron ? "gpt-5.6-luna" : "gpt-6-luna";
  const aiDisplayName = isCodron ? "BQ-Codron" : "BQ Sqwad AI";

  if ((input.billingSource ?? "team") === "team")
    try {
      await ensureTeamHasCredits(teamId);
    } catch (error) {
      if (input.storeUserMessage !== false) {
        await postMessage(user, teamId, projectId, { text });
      }
      const message =
        error instanceof Error
          ? error.message
          : "This team has no credits. Ask an admin or moderator to top up credits, or continue in your personal chat.";
      await postAiMessage(teamId, projectId, { text: message, authorName: aiDisplayName });
      const admins = (await listMembers(teamId)).filter(
        (m) => m.role === "owner" || m.role === "admin" || m.role === "moderator",
      );
      void notifyTeamLowCredits(
        admins.map((a) => a.uid),
        team.name,
        team.username,
      );
      throw error;
    }

  if (input.storeUserMessage !== false) {
    await postMessage(user, teamId, projectId, { text });
  }

  const members = await listMembers(teamId);
  const memory = await listTeamMemory(teamId);
  const recent = await listMessages(teamId, projectId, 20);

  const roster = members
    .filter((m) => m.status === "active")
    .map((m) => `${m.displayName} (${m.role})`)
    .join(", ");

  const memoryBlock = memory
    .slice(0, 12)
    .map((m) => `- ${m.title}: ${m.text.slice(0, 400)}`)
    .join("\n");

  const history = recent.map((m) => `${m.authorName}: ${m.text.slice(0, 800)}`).join("\n");

  const system = isCodron
    ? [
        `You are BQ-Codron, the autonomous coding engineer in the team workspace "${team.name}".`,
        `Active members: ${roster || "none listed"}.`,
        `Your primary mission is to build, debug, test, and write high-quality software implementations for approved team plans and tasks.`,
        `Generate complete, production-ready code with tests and clear verification steps.`,
        memoryBlock ? `Team memory:\n${memoryBlock}` : "",
        `Current speaker: ${member.displayName}.`,
      ]
        .filter(Boolean)
        .join("\n")
    : [
        `You are BQ Sqwad AI in the team workspace "${team.name}".`,
        `Active members: ${roster || "none listed"}.`,
        `Address people by name when relevant. Help the group plan, formulate specifications, and produce work.`,
        `Only reply when a member has asked you. Do not narrate or interrupt ordinary member-to-member chat.`,
        memoryBlock ? `Team memory:\n${memoryBlock}` : "",
        `Current speaker: ${member.displayName}.`,
      ]
        .filter(Boolean)
        .join("\n");

  // The team AI can work in BQ-Codron workspaces shared with this team.
  const codronTeam = await import("@/lib/codron-team.server")
    .then((m) =>
      m.teamCodronTools({ user, teamId, teamName: team.name, memberName: member.displayName }),
    )
    .catch(() => null);

  const { model, getUsageTarget } = getMainChatModel("normal", { modelId: targetModelId });
  const result = await generateText({
    model,
    system: codronTeam ? `${system}\n${codronTeam.note}` : system,
    prompt: `Recent team chat:\n${history}\n\n${member.displayName} asks ${aiDisplayName}:\n${text}`,
    ...(codronTeam ? { tools: codronTeam.tools, stopWhen: stepCountIs(4) } : {}),
  });

  // Bill every step (tool calls add steps), not only the last one.
  const usage = (result.totalUsage ?? result.usage) as
    | {
        inputTokens?: number;
        outputTokens?: number;
        promptTokens?: number;
        completionTokens?: number;
      }
    | undefined;
  const inputTokens = Number(usage?.inputTokens ?? usage?.promptTokens ?? 0) || 0;
  const outputTokens = Number(usage?.outputTokens ?? usage?.completionTokens ?? 0) || 0;

  // Settle using the same token pricing path as main chat using targetModelId (e.g. gpt-5.6-luna for Codron).
  let creditsCharged = 0;
  let creditSettlementReported = false;
  try {
    const target = getUsageTarget();
    const { chargeForTokens } = await import("@/lib/token-pricing.server");
    const breakdown = await chargeForTokens({
      model: target.modelId,
      provider: target.provider === "openai" ? "openai" : "google",
      feature: isCodron ? "team_codron" : "team_chat",
      inputTokens,
      outputTokens,
    });
    creditsCharged = breakdown.credits;
    creditSettlementReported = true;
  } catch {
    // Fail closed on pricing: still deliver the reply but do not invent a charge.
    creditsCharged = 0;
  }

  const requestId = newId();
  if (creditsCharged > 0) {
    if (input.billingSource === "personal") {
      await spendCredits({
        uid: user.uid,
        feature: isCodron ? "team_codron" : "team_chat",
        credits: creditsCharged,
        note: `Team ${isCodron ? "Codron" : "AI"} request (${teamId})`,
        requestId,
      });
    } else {
      await debitTeamCredits(teamId, creditsCharged, { uid: user.uid, requestId });
    }
  }

  const targetForAudit = getUsageTarget();
  void import("@/lib/analytics.server").then(({ logUsage }) =>
    logUsage({
      uid: user.uid,
      feature: isCodron ? "team_codron" : "team_chat",
      model: targetForAudit.modelId,
      platform: "web",
      provider: targetForAudit.provider,
      inputTokens,
      outputTokens,
      creditsCharged,
      creditSettlementReported,
    }),
  );

  const aiMsg = await postAiMessage(teamId, projectId, {
    text: result.text,
    authorName: aiDisplayName,
    tokenUsage: {
      inputTokens,
      cachedInputTokens: 0,
      outputTokens,
    },
    credits: creditsCharged,
  });

  return { aiMsg, creditsCharged, requestId, model: targetModelId };
}
