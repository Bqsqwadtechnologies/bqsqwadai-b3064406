/** Client-safe policy shape; provider rates and calculations stay server-side. */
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

export function isPlanFeatureIncluded(plan: { enabled: boolean; includedFeatures?: string[] } | undefined, expiresAt: string | null, feature: string, now = Date.now()): boolean {
  return Boolean(plan?.enabled && expiresAt && Date.parse(expiresAt) > now && plan.includedFeatures?.includes(feature));
}