/** BQ customer credit billing uses the configured per-token and per-second rules. */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { getBalance, getPricing } from "@/lib/credits.server";
import { resolveTokenRule, PricingUnavailableError } from "@/lib/token-pricing.server";
import { isPlanFeatureIncluded } from "@/lib/usage-billing";
import { creditsPerToken, cachedInputCreditsPerToken, outputCreditsPerToken } from "@/lib/token-pricing";

export async function planIncludesUsage(uid: string, feature: string): Promise<boolean> {
  const [balance, pricing] = await Promise.all([getBalance(uid), getPricing()]);
  const plan = pricing.subscriptions.find((p) => p.id === balance.plan);
  return isPlanFeatureIncluded(plan, balance.subscriptionExpiresAt, feature);
}

export function canonicalProvider(provider: string, model: string): string {
  const key = provider.toLowerCase();
  const modelId = model.trim().toLowerCase();
  if (key.includes("openai")) return "openai";
  if (key.includes("gateway") || key.includes("lovable")) return "lovable-gateway";
  if (key.includes("gemini") || key === "google") return "google-gemini";
  // Gateway responses may report the underlying routed model with a provider
  // prefix (for example, "google/gemini-…" or "openai/gpt-…"). Resolve that
  // prefix so settlement selects the matching active token-price rule.
  if (/^(?:google\/)?gemini(?:[-/]|$)/.test(modelId)) return "google-gemini";
  if (/^(?:openai\/)?(?:gpt-|o[134](?:-|$))/.test(modelId)) return "openai";
  if (/^(?:anthropic\/)?claude(?:-|$)/.test(modelId)) return "anthropic";
  return provider;
}

export async function priceProviderTokens(input: { model: string; provider?: string; feature: string; planId?: string; customerClass?: "free" | "paid"; inputTokens: number; outputTokens: number; cachedInputTokens?: number; inputImageTokens?: number; outputImageTokens?: number; audioInputTokens?: number; audioOutputTokens?: number; imageTextInput?: boolean }) {
  const provider = canonicalProvider(input.provider ?? "", input.model);
  const rule = await resolveTokenRule({ ...input, provider });
  if (!rule) throw new PricingUnavailableError("Provider usage rates are not configured for this model.");
  // Bill from configured customer credit rates, never from provider USD costs.
  const cachedInputTokens = Math.max(0, input.cachedInputTokens ?? 0);
  if (cachedInputTokens > input.inputTokens) {
    throw new PricingUnavailableError("Cached input token usage exceeds total input tokens.");
  }
  // Provider-reported modality tokens are removed from the generic totals
  // before applying text rates, so audio/image tokens are never double-billed.
  const inputAudioTokens = Math.max(0, Number(input.audioInputTokens || 0));
  const outputAudioTokens = Math.max(0, Number(input.audioOutputTokens || 0));
  const inputImageTokens = Math.max(0, Number(input.inputImageTokens || 0));
  const outputImageTokens = Math.max(0, Number(input.outputImageTokens || 0));
  if (inputAudioTokens + inputImageTokens > input.inputTokens ||
      outputAudioTokens + outputImageTokens > input.outputTokens) {
    throw new PricingUnavailableError("Provider modality usage exceeds the reported token totals.");
  }
  const textInputTokens = input.inputTokens - inputAudioTokens - inputImageTokens;
  const textOutputTokens = input.outputTokens - outputAudioTokens - outputImageTokens;
  const modalityRates = [
    ["input audio", inputAudioTokens, rule.inputAudioCreditsPerToken],
    ["output audio", outputAudioTokens, rule.outputAudioCreditsPerToken],
    ["input image", inputImageTokens, rule.inputImageCreditsPerToken],
    ["output image", outputImageTokens, rule.outputImageCreditsPerToken],
  ] as const;
  for (const [label, count, rate] of modalityRates) {
    if (count > 0 && (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0)) {
      throw new PricingUnavailableError(`No customer credit rate is configured for ${label} tokens.`);
    }
  }
  const textCachedInputTokens = Math.min(textInputTokens, cachedInputTokens);
  const textUncachedInputTokens = Math.max(0, textInputTokens - textCachedInputTokens);
  const rawCredits =
    textUncachedInputTokens * creditsPerToken(rule) +
    textCachedInputTokens * cachedInputCreditsPerToken(rule) +
    textOutputTokens * outputCreditsPerToken(rule) +
    inputAudioTokens * Number(rule.inputAudioCreditsPerToken || 0) +
    outputAudioTokens * Number(rule.outputAudioCreditsPerToken || 0) +
    inputImageTokens * Number(rule.inputImageCreditsPerToken || 0) +
    outputImageTokens * Number(rule.outputImageCreditsPerToken || 0);
  // No minimum deduction: bill only the measured usage at the configured customer rates.
  const credits = rawCredits > 0
    ? Math.round((rawCredits + Number.EPSILON) * 10_000_000) / 10_000_000
    : 0;
  const providerCostUsd = 0;

}

export async function priceProviderDuration(kind: keyof ConnectionRates, seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Invalid duration usage.");
  const operationByKind: Record<keyof ConnectionRates, string> = {
    liveVoiceUsdPerMinute: "live.voice",
    liveCameraUsdPerMinute: "live.camera",
    transcriptionUsdPerMinute: "speech.transcribe",
  };
  const operation = operationByKind[kind];
  const { listGenerationRules } = await import("@/lib/token-pricing.server");
  const rule = (await listGenerationRules()).find((candidate) =>
    candidate.operation === operation && candidate.status === "active",
  );
  if (!rule) {
    throw new PricingUnavailableError(
      `No active credit price is configured for "${operation}". Configure it in the website admin dashboard before starting this feature.`,
    );
  }
  if (rule.unit !== "none" && rule.unit !== "second" && rule.unit !== "minute") {
    throw new PricingUnavailableError(`The credit-price unit for "${operation}" must be seconds or minutes.`);
  }
  const units = rule.unit === "minute" ? seconds / 60 : rule.unit === "second" ? seconds : 0;
  const credits = Number((rule.credits + rule.creditsPerUnit * units).toFixed(7));
  const providerCostUsd = 0;
  return { credits, providerCostUsd, ruleVersion: `${rule.id}:v${rule.version}` };
}