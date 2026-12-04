/** BQ customer credit billing uses the configured per-token and per-second rules. */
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
  if (modelId.startsWith("google/gemini") || /^gemini(?:-|$)/.test(modelId)) return "google-gemini";
  if (modelId.startsWith("openai/gpt-") || /^gpt-|^o[134](?:-|$)/.test(modelId)) return "openai";
  if (modelId.startsWith("anthropic/claude") || /^claude(?:-|$)/.test(modelId)) return "anthropic";
  return provider;
}

type TokenUsageInput = {
  model: string; provider?: string; feature: string; planId?: string;
  customerClass?: "free" | "paid"; inputTokens: number; outputTokens: number;
  cachedInputTokens?: number; inputImageTokens?: number; cachedInputImageTokens?: number;
  outputImageTokens?: number; audioInputTokens?: number; cachedInputAudioTokens?: number;
  audioOutputTokens?: number; reasoningTokens?: number;
  /** Consumer feature + server-selected pricing mode (standard 1×, advanced modes admin-set, default 3×). */
  consumerFeature?: string; pricingMode?: string;
};

export async function priceProviderTokens(input: TokenUsageInput) {
  const provider = canonicalProvider(input.provider ?? "", input.model);
  const rule = await resolveTokenRule({ ...input, provider });
  if (!rule) throw new PricingUnavailableError("Credit pricing is not configured for this model.");
  const inputAudioTokens = Math.max(0, Number(input.audioInputTokens || 0));
  const cachedInputAudioTokens = Math.max(0, Number(input.cachedInputAudioTokens || 0));
  const outputAudioTokens = Math.max(0, Number(input.audioOutputTokens || 0));
  const inputImageTokens = Math.max(0, Number(input.inputImageTokens || 0));
  const cachedInputImageTokens = Math.max(0, Number(input.cachedInputImageTokens || 0));
  const outputImageTokens = Math.max(0, Number(input.outputImageTokens || 0));
  if (inputAudioTokens + inputImageTokens > input.inputTokens ||
      outputAudioTokens + outputImageTokens > input.outputTokens ||
      cachedInputAudioTokens > inputAudioTokens || cachedInputImageTokens > inputImageTokens) {
    throw new PricingUnavailableError("Reported modality usage is inconsistent with total token usage.");
  }
  const textInputTokens = input.inputTokens - inputAudioTokens - inputImageTokens;
  const textOutputTokens = input.outputTokens - outputAudioTokens - outputImageTokens;
  const reasoningTokens = Math.min(textOutputTokens, Math.max(0, Number(input.reasoningTokens || 0)));
  const normalOutputTokens = textOutputTokens - reasoningTokens;
  const reasoningRate = input.feature === "live-voice" ? 0.0002
    : input.feature === "live-camera" ? 0.0006
    : Number(rule.reasoningCreditsPerToken ?? outputCreditsPerToken(rule));
  const cachedInputTokens = Math.min(textInputTokens, Math.max(0, input.cachedInputTokens || 0));
  const modalityRates = [
    ["input audio", inputAudioTokens - cachedInputAudioTokens, rule.inputAudioCreditsPerToken],
    ["cached input audio", cachedInputAudioTokens, rule.cachedInputAudioCreditsPerToken],
    ["output audio", outputAudioTokens, rule.outputAudioCreditsPerToken],
    ["input image", inputImageTokens - cachedInputImageTokens, rule.inputImageCreditsPerToken],
    ["cached input image", cachedInputImageTokens, rule.cachedInputImageCreditsPerToken],
    ["output image", outputImageTokens, rule.outputImageCreditsPerToken],
  ] as const;
  for (const [label, count, rate] of modalityRates) {
    if (count > 0 && (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0)) {
      throw new PricingUnavailableError(`No BQ credit rate is configured for ${label} tokens.`);
    }
  }
  const rawCredits =
    Math.max(0, textInputTokens - cachedInputTokens) * creditsPerToken(rule) +
    cachedInputTokens * cachedInputCreditsPerToken(rule) +
    normalOutputTokens * outputCreditsPerToken(rule) +
    reasoningTokens * reasoningRate +
    (inputAudioTokens - cachedInputAudioTokens) * Number(rule.inputAudioCreditsPerToken || 0) +
    cachedInputAudioTokens * Number(rule.cachedInputAudioCreditsPerToken || 0) +
    outputAudioTokens * Number(rule.outputAudioCreditsPerToken || 0) +
    (inputImageTokens - cachedInputImageTokens) * Number(rule.inputImageCreditsPerToken || 0) +
    cachedInputImageTokens * Number(rule.cachedInputImageCreditsPerToken || 0) +
    outputImageTokens * Number(rule.outputImageCreditsPerToken || 0);
  // Normalize floating-point noise without truncating the configured tiny
  // per-token rates (15 significant digits preserves their useful precision).
  const baseCredits = rawCredits > 0 ? Number(rawCredits.toPrecision(15)) : 0;
  let modeMultiplier = 1;
  let pricingMode = "standard";
  let modeConfigVersion = 0;
  if (input.consumerFeature && input.pricingMode && input.pricingMode !== "standard") {
    const { modeMultiplierFor } = await import("@/lib/pricing-modes.server");
    const resolved = await modeMultiplierFor(input.consumerFeature, input.pricingMode);
    modeMultiplier = resolved.multiplier;
    pricingMode = resolved.mode;
    modeConfigVersion = resolved.version;
  }
  const { applyModeMultiplier } = await import("@/lib/pricing-modes");
  const credits = applyModeMultiplier(baseCredits, modeMultiplier);
  return {
    credits, baseCredits, modeMultiplier, pricingMode, modeConfigVersion,
    providerCostUsd: 0, ruleVersion: `${rule.id}:v${rule.version}`,
  };
}

export async function priceProviderDuration(operation: "live.voice" | "live.camera" | "speech.transcribe" | "speech.synthesize", seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Invalid duration usage.");
  const { listGenerationRules } = await import("@/lib/token-pricing.server");
  const rule = (await listGenerationRules()).find(candidate =>
    candidate.operation === operation && candidate.status === "active" &&
    (!candidate.model || candidate.model === "*")
  );
  if (!rule) throw new PricingUnavailableError(`No active BQ credit price is configured for "${operation}".`);
  if (rule.unit !== "second" && rule.unit !== "minute") {
    throw new PricingUnavailableError(`The BQ credit-price unit for "${operation}" must be seconds or minutes.`);
  }
  const units = rule.unit === "minute" ? seconds / 60 : seconds;
  const credits = Number((rule.credits + rule.creditsPerUnit * units).toFixed(7));
  return { credits, providerCostUsd: 0, ruleVersion: `${rule.id}:v${rule.version}` };
}
