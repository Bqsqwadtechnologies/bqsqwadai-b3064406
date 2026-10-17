/** Private cost-plus billing; changing percentages never writes provider rates. */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { getBalance, getPricing } from "@/lib/credits.server";
import { resolveTokenRule, PricingUnavailableError } from "@/lib/token-pricing.server";
import { isPlanFeatureIncluded, usageCredits, type UsageBillingPolicy } from "@/lib/usage-billing";

export async function getUsageBillingPolicy(): Promise<UsageBillingPolicy> {
  const row = await adminGetDoc("config/usageBilling");
  const percent = (value: unknown, fallback: number) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
  return {
    markupPercent: percent(row?.markupPercent, 80),
    feePercent: percent(row?.feePercent, 30),
    usdPerCredit: typeof row?.usdPerCredit === "number" && row.usdPerCredit > 0 ? row.usdPerCredit : null,
    version: typeof row?.version === "number" ? row.version : 0,
  };
}

export async function saveUsageBillingPolicy(input: Omit<UsageBillingPolicy, "version">): Promise<UsageBillingPolicy> {
  if (!Number.isFinite(input.markupPercent) || input.markupPercent < 0 || !Number.isFinite(input.feePercent) || input.feePercent < 0 || input.usdPerCredit === null || !Number.isFinite(input.usdPerCredit) || input.usdPerCredit <= 0) throw new Error("Enter valid percentages and a positive USD value per credit.");
  const current = await getUsageBillingPolicy();
  const next = { ...input, version: current.version + 1 };
  await adminSetDoc("config/usageBilling", { ...next, updatedAt: new Date().toISOString() });
  return next;
}

export async function planIncludesUsage(uid: string, feature: string): Promise<boolean> {
  const [balance, pricing] = await Promise.all([getBalance(uid), getPricing()]);
  const plan = pricing.subscriptions.find((p) => p.id === balance.plan);
  return isPlanFeatureIncluded(plan, balance.subscriptionExpiresAt, feature);
}

export function canonicalProvider(provider: string, model: string): string {
  const key = provider.toLowerCase();
  if (key.includes("openai")) return "openai";
  if (key.includes("gateway")) return "lovable-gateway";
  if (key.includes("gemini") || key === "google") return "google-gemini";
  if (/^gpt-|^o[134]/.test(model)) return "openai";
  if (model.startsWith("gemini")) return "google-gemini";
  return provider;
}

export async function priceProviderTokens(input: { model: string; provider?: string; feature: string; planId?: string; inputTokens: number; outputTokens: number; cachedInputTokens?: number; inputImageTokens?: number; outputImageTokens?: number }) {
  const provider = canonicalProvider(input.provider ?? "", input.model);
  const [rule, policy] = await Promise.all([resolveTokenRule({ ...input, provider }), getUsageBillingPolicy()]);
  if (!rule || rule.inputUsdPerMillion === undefined || rule.outputUsdPerMillion === undefined) throw new PricingUnavailableError("Provider usage rates are not configured for this model.");
  const cached = Math.min(input.inputTokens, Math.max(0, input.cachedInputTokens ?? 0));
  for (const value of [input.inputTokens, input.outputTokens, input.cachedInputTokens ?? 0, input.inputImageTokens ?? 0, input.outputImageTokens ?? 0]) if (!Number.isFinite(value) || value < 0) throw new PricingUnavailableError("Invalid provider usage report.");
  if (cached > 0 && rule.cachedInputUsdPerMillion === undefined) throw new PricingUnavailableError("Cached provider usage rate is not configured for this model.");
  if ((input.inputImageTokens ?? 0) > 0 && rule.inputImageUsdPerMillion === undefined) throw new PricingUnavailableError("Image input provider rate is not configured.");
  if ((input.outputImageTokens ?? 0) > 0 && rule.outputImageUsdPerMillion === undefined) throw new PricingUnavailableError("Image output provider rate is not configured.");
  const providerCostUsd = ((input.inputTokens - cached) * rule.inputUsdPerMillion + cached * (rule.cachedInputUsdPerMillion ?? 0) + input.outputTokens * rule.outputUsdPerMillion + (input.inputImageTokens ?? 0) * (rule.inputImageUsdPerMillion ?? 0) + (input.outputImageTokens ?? 0) * (rule.outputImageUsdPerMillion ?? 0)) / 1_000_000;
  return { credits: usageCredits(providerCostUsd, policy), providerCostUsd, policy, ruleVersion: `${rule.id}:v${rule.version}`, provider };
}