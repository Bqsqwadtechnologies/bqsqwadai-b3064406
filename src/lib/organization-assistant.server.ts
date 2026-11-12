/**
 * Organization AI assistant runtime — server only.
 *
 * Answers organization questions using ONLY knowledge the asking member is
 * allowed to see (organization / their department / their team / the open
 * workspace). Usage is measured from the provider's own token report, priced by
 * the administrator-configured token rules, charged through the shared credit
 * ledger, and stored as an organization usage record.
 *
 * Smart Highlight: when enabled for the organization, the model marks facts that
 * come from the supplied sources as ==fact== and labels anything it inferred, so
 * the interface can visually separate retrieved information from reasoning. The
 * assistant never invents a fact to fill a highlight.
 */
import { generateText } from "ai";
import { resolveChatModel, resolveFallbackChatModel } from "@/lib/ai-gateway.server";
import { spendCredits } from "@/lib/credits.server";
import { chargeForTokens, PricingUnavailableError } from "@/lib/token-pricing.server";
import { newId } from "@/lib/business.server";
import {
  knowledge as orgKnowledge,
  logActivity,
  recordUsage,
  requireOrgFeature,
  type Membership,
} from "@/lib/organization.server";

export type OrgAnswer = {
  answer: string;
  /** Knowledge entries actually used, for source attribution in the UI. */
  sources: Array<{ id: string; title: string; scope: string; version: number }>;
  smartHighlight: boolean;
  usage: { inputTokens: number; outputTokens: number; creditsCharged: number; model: string; provider: string };
  operationId: string;
};

const SMART_HIGHLIGHT_RULES = `
Smart Highlight is enabled. Wrap the exact words of genuinely important facts
that come from the supplied ORGANIZATION KNOWLEDGE in double equals, like
==this fact==. Highlight entities, products, specifications, people, dates,
tasks, requirements and decisions. Anything you reason or estimate yourself must
NOT be highlighted and must be prefixed with "Inference:". Never highlight
something that is not in the sources, and never invent a fact to have something
to highlight.`;

export async function answerForOrganization(input: {
  membership: Membership;
  workspaceId: string | null;
  question: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<OrgAnswer> {
  const { membership, workspaceId, question } = input;
  const plan = await requireOrgFeature(membership.org, "assistant");

  const retrieved = await orgKnowledge.retrieve(
    membership.org.id,
    membership.member,
    workspaceId,
    question,
  );

  const context = retrieved
    .map(
      (entry, index) =>
        `[[source ${index + 1} · ${entry.meta.title} · ${entry.meta.scope} · v${entry.meta.version}]]\n${entry.body.slice(0, 6000)}`,
    )
    .join("\n\n");

  const highlight = membership.org.smartHighlight;
  const system = [
    `You are the Organization AI assistant for ${membership.org.name}, powered by BQ Sqwad AI (BQ Sqwad Technologies).`,
    `The person asking is ${membership.member.name || membership.member.email} with the role "${membership.member.role}".`,
    `Help with organization questions, internal knowledge, document analysis, policy questions, project planning, reports, meeting summaries, task generation, research and strategic analysis.`,
    `Use ONLY the organization knowledge provided below plus the conversation. If the knowledge does not cover something, say clearly that the organization's knowledge base does not contain it — never guess an internal fact, number, policy or customer.`,
    highlight ? SMART_HIGHLIGHT_RULES : "",
    context ? `ORGANIZATION KNOWLEDGE:\n${context}` : "ORGANIZATION KNOWLEDGE: (nothing authorized for this member matches this question)",
  ]
    .filter(Boolean)
    .join("\n\n");

  const messages = [
    ...(input.history ?? []).slice(-16),
    { role: "user" as const, content: question },
  ];

  const primary = resolveChatModel({ complex: true });
  if (!primary) {
    throw new Error("The organization assistant runtime is unavailable right now. No answer was generated and nothing was charged.");
  }

  let used = primary;
  let result;
  try {
    result = await generateText({ model: primary.model, system, messages });
  } catch (primaryError) {
    const fallback = resolveFallbackChatModel(primary.provider, { complex: true });
    if (!fallback) throw primaryError;
    used = fallback;
    result = await generateText({ model: fallback.model, system, messages });
  }

  const inputTokens = result.usage?.inputTokens ?? 0;
  const outputTokens = result.usage?.outputTokens ?? 0;
  const operationId = newId();

  // Charging happens only against measured usage and a configured rate.
  let creditsCharged = 0;
  let creditSettlementReported = false;
  let ruleVersion = "unpriced";
  try {
    const charge = await chargeForTokens({
      model: used.modelId,
      provider: used.provider,
      feature: "organization.assistant",
      planId: plan.id,
      inputTokens,
      outputTokens,
    });
    creditsCharged = charge.credits;
    creditSettlementReported = true;
    ruleVersion = charge.ruleVersion;
    if (creditsCharged > 0) {
      await spendCredits({
        uid: membership.member.uid ?? membership.org.ownerUid,
        feature: "organization.assistant",
        credits: creditsCharged,
        note: `Organization AI · ${membership.org.name}`,
        type: "usage",
        requestId: operationId,
        metadata: { orgId: membership.org.id, model: used.modelId, ruleVersion },
      });
    }
  } catch (error) {
    if (!(error instanceof PricingUnavailableError)) throw error;
    // Honest behaviour: record the usage as unpriced rather than invent a charge.
    ruleVersion = "unpriced";
  }

  await recordUsage({
    orgId: membership.org.id,
    uid: membership.member.uid ?? membership.org.ownerUid,
    feature: "organization.assistant",
    model: used.modelId,
    provider: used.provider,
    inputTokens,
    outputTokens,
    creditsCharged,
    ruleVersion,
    operationId,
  });
  void import("@/lib/analytics.server").then(({ logUsage }) =>
    logUsage({
      uid: membership.member.uid ?? membership.org.ownerUid,
      feature: "organization.assistant",
      model: used.modelId,
      provider: used.provider,
      platform: "web",
      inputTokens,
      outputTokens,
      creditsCharged,
      creditSettlementReported,
    }),
  );

  await logActivity(
    membership.org.id,
    "assistant.answer",
    question.slice(0, 160),
    membership.member.email,
  );

  return {
    answer: result.text,
    sources: retrieved.map((entry) => ({
      id: entry.meta.id,
      title: entry.meta.title,
      scope: entry.meta.scope,
      version: entry.meta.version,
    })),
    smartHighlight: highlight,
    usage: {
      inputTokens,
      outputTokens,
      creditsCharged,
      model: used.modelId,
      provider: used.provider,
    },
    operationId,
  };
}
