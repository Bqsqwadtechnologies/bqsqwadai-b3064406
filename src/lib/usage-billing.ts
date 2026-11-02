/** Client-safe policy shape; provider rates and calculations stay server-side. */
import type { TokenCreditRateSource } from "@/lib/token-pricing";
import { creditsPerToken, cachedInputCreditsPerToken, outputCreditsPerToken } from "@/lib/token-pricing";

export type UsageBillingPolicy = {
  markupPercent: number;
  feePercent: number;
  /** Live USD value of one credit, independent of provider rates. */
  usdPerCredit: number | null;
  version: number;
};

export function customerUsageUsd(providerCostUsd: number, policy: Pick<UsageBillingPolicy, "markupPercent" | "feePercent">): number {
  for (const value of [providerCostUsd, policy.markupPercent, policy.feePercent]) {
    if (!Number.isFinite(value) || value < 0) throw new Error("Usage pricing must be finite and non-negative.");
  }
  return providerCostUsd * (1 + policy.markupPercent / 100) * (1 + policy.feePercent / 100);
}

export function usageCredits(providerCostUsd: number, policy: UsageBillingPolicy): number {
  if (policy.usdPerCredit === null || !Number.isFinite(policy.usdPerCredit) || policy.usdPerCredit <= 0) {
    throw new Error("Usage credit conversion is not configured.");
  }
  return Math.round(customerUsageUsd(providerCostUsd, policy) / policy.usdPerCredit * 10_000_000) / 10_000_000;
}

/** Customer-set credit prices per ONE token. Legacy per-1k fields remain readable. */
export type CustomerTokenCreditRates = TokenCreditRateSource & { minimumCredits?: number };

export function tokenUsageCredits(
  usage: { inputTokens: number; outputTokens: number; cachedInputTokens?: number },
  rates: CustomerTokenCreditRates,
  precision = 7,
): number {
  const input = usage.inputTokens;
  const output = usage.outputTokens;
  const cached = usage.cachedInputTokens ?? 0;
  const inputRate = creditsPerToken(rates);
  const cachedRate = cachedInputCreditsPerToken(rates);
  const outputRate = outputCreditsPerToken(rates);
  const prices = [inputRate, cachedRate, outputRate, rates.minimumCredits ?? 0];
  if (![input, output, cached].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !prices.every((n) => Number.isFinite(n) && n >= 0) ||
      cached > input) {
    throw new Error("Customer credit prices or provider token usage are invalid or incomplete.");
  }
  const uncached = input - cached;
  const charge = uncached * inputRate + cached * cachedRate + output * outputRate;
  const minimum = rates.minimumCredits ?? 0;
  const places = Math.min(7, Math.max(0, Math.round(precision)));
  const factor = 10 ** places;
  return Math.round(Math.max(minimum, charge) * factor) / factor;
}

export function durationUsageCredits(seconds: number, creditsPerMinute: number, precision = 7): number {
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(creditsPerMinute) || creditsPerMinute < 0) {
    throw new Error("Duration credit pricing is invalid.");
  }
  const places = Math.min(7, Math.max(0, Math.round(precision)));
  const factor = 10 ** places;
  return Math.round((seconds / 60 * creditsPerMinute) * factor) / factor;
}

export function isPlanFeatureIncluded(plan: { enabled: boolean; includedFeatures?: string[] } | undefined, expiresAt: string | null, feature: string, now = Date.now()): boolean {
  return Boolean(plan?.enabled && expiresAt && Date.parse(expiresAt) > now && plan.includedFeatures?.includes(feature));
}