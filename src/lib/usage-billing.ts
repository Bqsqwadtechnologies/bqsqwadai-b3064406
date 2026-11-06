import { creditsPerToken, cachedInputCreditsPerToken, outputCreditsPerToken, type TokenCreditRateSource } from "./token-pricing";

/** Customer-set credit prices per ONE token. Legacy per-1k fields remain readable. */
export type CustomerTokenCreditRates = TokenCreditRateSource;

export function tokenUsageCredits(
  usage: { inputTokens: number; outputTokens: number; cachedInputTokens?: number },
  rates: CustomerTokenCreditRates,
  precision = 15,
): number {
  const input = usage.inputTokens;
  const output = usage.outputTokens;
  const cached = usage.cachedInputTokens ?? 0;
  const inputRate = creditsPerToken(rates);
  const cachedRate = cachedInputCreditsPerToken(rates);
  const outputRate = outputCreditsPerToken(rates);
  const prices = [inputRate, cachedRate, outputRate];
  if (![input, output, cached].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !prices.every((n) => Number.isFinite(n) && n >= 0) ||
      cached > input) {
    throw new Error("Customer credit rates or token usage are invalid or incomplete.");
  }
  const uncached = input - cached;
  const charge = uncached * inputRate + cached * cachedRate + output * outputRate;
  const places = Math.min(15, Math.max(0, Math.round(precision)));
  const factor = 10 ** places;
  return Math.round((charge + Number.EPSILON) * factor) / factor;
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