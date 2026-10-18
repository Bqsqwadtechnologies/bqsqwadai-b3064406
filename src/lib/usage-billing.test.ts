import { describe, expect, it } from "vitest";
import { customerUsageUsd, usageCredits, isPlanFeatureIncluded } from "./usage-billing";
import { DEFAULT_USAGE_POLICY, normaliseUsagePolicy, DEFAULT_SEARCH_CREDITS } from "./usage-billing-policy";

describe("uploaded pricing rules", () => {
  it("applies 600% profit exactly once, with no additional fee", () => {
    expect(customerUsageUsd(1, DEFAULT_USAGE_POLICY)).toBe(7);
    expect(usageCredits(1, DEFAULT_USAGE_POLICY)).toBe(87.51094);
  });
  it("uses the 0.07999 USD credit reference", () => {
    expect(DEFAULT_USAGE_POLICY.usdPerCredit).toBe(0.07999);
    expect(usageCredits(0.07999, DEFAULT_USAGE_POLICY)).toBe(7);
  });
  it("preserves independently configured Tavily prices", () => {
    expect(DEFAULT_SEARCH_CREDITS["web.search"]).toBe(1.7);
    expect(DEFAULT_SEARCH_CREDITS["web.research"]).toBe(5);
  });
  it("migrates only identifiable untouched legacy defaults", () => {
    expect(normaliseUsagePolicy({ markupPercent: 80, feePercent: 30, version: 0 }).markupPercent).toBe(600);
    expect(normaliseUsagePolicy(null).feePercent).toBe(0);
  });
  it("preserves intentionally saved custom pricing", () => {
    expect(normaliseUsagePolicy({ markupPercent: 80, feePercent: 30, version: 1, usdPerCredit: 0.2 })).toEqual({ markupPercent: 80, feePercent: 30, version: 1, usdPerCredit: 0.2 });
    expect(normaliseUsagePolicy({ markupPercent: 250, feePercent: 0 }).markupPercent).toBe(250);
  });
  it("exempts only an explicitly covered feature in a current enabled plan", () => {
    const plan = { enabled: true, includedFeatures: ["chat"] };
    expect(isPlanFeatureIncluded(plan, "2026-10-19", "chat", Date.parse("2026-10-18"))).toBe(true);
    expect(isPlanFeatureIncluded(plan, "2026-10-19", "image", Date.parse("2026-10-18"))).toBe(false);
    expect(isPlanFeatureIncluded(plan, "2026-10-17", "chat", Date.parse("2026-10-18"))).toBe(false);
    expect(isPlanFeatureIncluded({ ...plan, enabled: false }, "2026-10-19", "chat", Date.parse("2026-10-18"))).toBe(false);
  });
});