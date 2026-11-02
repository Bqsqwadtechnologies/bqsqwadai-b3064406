import { describe, expect, it } from "vitest";
import { durationUsageCredits, tokenUsageCredits, isPlanFeatureIncluded } from "./usage-billing";
import { normaliseUsagePolicy, DEFAULT_SEARCH_CREDITS } from "./usage-billing-policy";

describe("website-admin credit pricing", () => {
  it("charges uncached input, cached input and output from explicit credit rates", () => {
    expect(tokenUsageCredits(
      { inputTokens: 3000, cachedInputTokens: 1000, outputTokens: 300 },
      { inputCreditsPer1k: 0.03, cachedInputCreditsPer1k: 0.003, outputCreditsPer1k: 0.24 },
    )).toBe(0.135);
  });

  it("accepts canonical credits-per-token rates and legacy per-1k rates identically", () => {
    const usage = { inputTokens: 3000, cachedInputTokens: 1000, outputTokens: 300 };
    expect(tokenUsageCredits(usage, {
      inputCreditsPerToken: 0.00003,
      cachedInputCreditsPerToken: 0.000003,
      outputCreditsPerToken: 0.00024,
    })).toBeCloseTo(0.135, 10);
    expect(tokenUsageCredits(usage, {
      inputCreditsPer1k: 0.03,
      cachedInputCreditsPer1k: 0.003,
      outputCreditsPer1k: 0.24,
    })).toBeCloseTo(0.165, 10);
  });

  it("supports seven-decimal prices and intentionally free rates", () => {
    expect(tokenUsageCredits(
      { inputTokens: 1000, outputTokens: 0 },
      { inputCreditsPer1k: 0.0000001, cachedInputCreditsPer1k: 0, outputCreditsPer1k: 0 },
    )).toBe(0.0000001);
    expect(tokenUsageCredits(
      { inputTokens: 1000, outputTokens: 1000 },
      { inputCreditsPer1k: 0, cachedInputCreditsPer1k: 0, outputCreditsPer1k: 0 },
    )).toBe(0);
  });

  it("requires complete and valid token pricing instead of guessing", () => {
    expect(() => tokenUsageCredits(
      { inputTokens: 100, outputTokens: 10 },
      { inputCreditsPer1k: 0.1, cachedInputCreditsPer1k: Number.NaN, outputCreditsPer1k: 0.2 },
    )).toThrow(/prices|usage/i);
  });

  it("prices duration usage directly from configured credits per minute", () => {
    expect(durationUsageCredits(90, 0.05)).toBe(0.075);
    expect(durationUsageCredits(60, 0)).toBe(0);
  });

  it("preserves independently configured fixed search prices", () => {
    expect(DEFAULT_SEARCH_CREDITS["web.search"]).toBe(1.7);
    expect(DEFAULT_SEARCH_CREDITS["web.research"]).toBe(5);
  });

  it("keeps legacy policy normalization from changing explicit customer credit rates", () => {
    expect(normaliseUsagePolicy({ markupPercent: 80, feePercent: 30, version: 0 }).markupPercent).toBe(600);
    expect(normaliseUsagePolicy(null).feePercent).toBe(0);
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
