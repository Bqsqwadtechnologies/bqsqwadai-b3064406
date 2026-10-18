import type { UsageBillingPolicy } from "./usage-billing";

/** Defaults are versioned separately from provider costs and fixed prices. */
export const USAGE_POLICY_SCHEMA = 2;
export const DEFAULT_USAGE_POLICY: UsageBillingPolicy = {
  markupPercent: 600,
  feePercent: 0,
  usdPerCredit: 0.07999,
  version: 0,
};
export const DEFAULT_SEARCH_CREDITS = { "web.search": 1.7, "web.research": 5 } as const;

export function normaliseUsagePolicy(row: Record<string, unknown> | null): UsageBillingPolicy {
  const percent = (v: unknown, fallback: number) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback;
  // Only identifiable old defaults migrate. Explicit/custom policy saves survive.
  const legacyDefault = row?.customized !== true && Number(row?.schemaVersion ?? 0) < USAGE_POLICY_SCHEMA &&
    (row?.version === undefined || row.version === 0) &&
    (row?.markupPercent === undefined || row.markupPercent === 80) &&
    (row?.feePercent === undefined || row.feePercent === 30);
  return {
    markupPercent: legacyDefault ? 600 : percent(row?.markupPercent, 600),
    feePercent: legacyDefault ? 0 : percent(row?.feePercent, 0),
    usdPerCredit: typeof row?.usdPerCredit === "number" && Number.isFinite(row.usdPerCredit) && row.usdPerCredit > 0 ? row.usdPerCredit : DEFAULT_USAGE_POLICY.usdPerCredit,
    version: typeof row?.version === "number" ? row.version : 0,
  };
}