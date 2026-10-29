/** Private cost-plus billing; changing percentages never writes provider rates. */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { getBalance, getPricing } from "@/lib/credits.server";
import { resolveTokenRule, PricingUnavailableError } from "@/lib/token-pricing.server";
import { isPlanFeatureIncluded, usageCredits, type UsageBillingPolicy } from "@/lib/usage-billing";
import { normaliseUsagePolicy, USAGE_POLICY_SCHEMA } from "@/lib/usage-billing-policy";
import { CONNECTION_DEFAULTS, tokenRates, providerTokenCost, durationCost, type ConnectionRates } from "@/lib/provider-rate-defaults";

export async function getUsageBillingPolicy(): Promise<UsageBillingPolicy> {
  const row = await adminGetDoc("config/usageBilling");
  return normaliseUsagePolicy(row);
}

export async function saveUsageBillingPolicy(input: Omit<UsageBillingPolicy, "version">): Promise<UsageBillingPolicy> {
  if (!Number.isFinite(input.markupPercent) || input.markupPercent < 0 || !Number.isFinite(input.feePercent) || input.feePercent < 0 || input.usdPerCredit === null || !Number.isFinite(input.usdPerCredit) || input.usdPerCredit <= 0) throw new Error("Enter valid percentages and a positive USD value per credit.");
  const current = await getUsageBillingPolicy();
  const next = { ...input, version: current.version + 1 };
  await adminSetDoc("config/usageBilling", { ...next, schemaVersion: USAGE_POLICY_SCHEMA, customized: true, updatedAt: new Date().toISOString() });
  return next;
}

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

export async function priceProviderTokens(input: { model: string; provider?: string; feature: string; planId?: string; inputTokens: number; outputTokens: number; cachedInputTokens?: number; inputImageTokens?: number; outputImageTokens?: number; audioInputTokens?: number; audioOutputTokens?: number; imageTextInput?: boolean }) {
  const provider = canonicalProvider(input.provider ?? "", input.model);
  const [rule, policy] = await Promise.all([resolveTokenRule({ ...input, provider }), getUsageBillingPolicy()]);
  if (!rule) throw new PricingUnavailableError("Provider usage rates are not configured for this model.");
  // Bill from configured customer credit rates, never from provider USD costs.
  const uncachedInputTokens = Math.max(0, input.inputTokens - (input.cachedInputTokens ?? 0));
  const inputCreditsPer1k = Number.isFinite(rule.inputCreditsPer1k) ? Math.max(0, rule.inputCreditsPer1k) : 0.03;
  const cachedRate = Number(rule.cachedInputCreditsPer1k);
  const cachedInputCreditsPer1k = Number.isFinite(cachedRate) ? Math.max(0, cachedRate) : 0.003;
  const outputCreditsPer1k = Number.isFinite(rule.outputCreditsPer1k) ? Math.max(0, rule.outputCreditsPer1k) : 0.24;
  const cachedInputTokens = Math.min(input.inputTokens, Math.max(0, input.cachedInputTokens ?? 0));
  const inputUsdPerMillion = Number.isFinite(rule.inputUsdPerMillion)
    ? Math.max(0, Number(rule.inputUsdPerMillion))
    : Number.isFinite(rule.inputUsdPerToken) ? Math.max(0, Number(rule.inputUsdPerToken) * 1_000_000) : undefined;
  const outputUsdPerMillion = Number.isFinite(rule.outputUsdPerMillion)
    ? Math.max(0, Number(rule.outputUsdPerMillion))
    : Number.isFinite(rule.outputUsdPerToken) ? Math.max(0, Number(rule.outputUsdPerToken) * 1_000_000) : undefined;
  const cachedUsdPerMillion = Number.isFinite(rule.cachedInputUsdPerMillion)
    ? Math.max(0, Number(rule.cachedInputUsdPerMillion))
    : Number.isFinite(rule.cachedInputUsdPerToken)
      ? Math.max(0, Number(rule.cachedInputUsdPerToken) * 1_000_000)
      : inputUsdPerMillion;
  // Customer credits use the admin-entered credit rates above. Provider USD
  // rates are calculated separately for private spend/profit reporting.
  const providerCostUsd = inputUsdPerMillion === undefined || outputUsdPerMillion === undefined
    ? 0
    : (uncachedInputTokens / 1_000_000) * inputUsdPerMillion +
      (cachedInputTokens / 1_000_000) * (cachedUsdPerMillion ?? inputUsdPerMillion) +
      (input.outputTokens / 1_000_000) * outputUsdPerMillion;
  const credits = Number((uncachedInputTokens * inputCreditsPer1k / 1000 + cachedInputTokens * cachedInputCreditsPer1k / 1000 + input.outputTokens * outputCreditsPer1k / 1000).toFixed(7));
  return { credits, providerCostUsd, policy, ruleVersion: `${rule.id}:v${rule.version}`, provider };
}

export async function getConnectionRates(): Promise<ConnectionRates> {
  const row = await adminGetDoc("config/providerConnections");
  return Object.fromEntries(Object.entries(CONNECTION_DEFAULTS).map(([key, fallback]) => [key, typeof row?.[key] === "number" && Number.isFinite(row[key]) && row[key] >= 0 ? row[key] : fallback])) as ConnectionRates;
}

export async function saveConnectionRates(rates: ConnectionRates) {
  for (const key of Object.keys(CONNECTION_DEFAULTS) as (keyof ConnectionRates)[]) if (!Number.isFinite(rates[key]) || rates[key] < 0) throw new Error("Enter non-negative provider minute costs.");
  await adminSetDoc("config/providerConnections", { ...rates, updatedAt: new Date().toISOString() });
  return rates;
}

export async function priceProviderDuration(kind: keyof ConnectionRates, seconds: number) {
  const [rates, policy] = await Promise.all([getConnectionRates(), getUsageBillingPolicy()]);
  const providerCostUsd = durationCost(seconds, rates[kind]);
  return { credits: usageCredits(providerCostUsd, policy), providerCostUsd, policy };
}