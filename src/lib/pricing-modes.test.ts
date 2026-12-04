import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  allowedPricingMode,
  applyModeMultiplier,
  canonicalConsumerFeature,
  DEFAULT_ADVANCED_MODE_MULTIPLIER,
  resolveModeMultiplier,
  sanitizeModeMultiplierConfig,
} from "./pricing-modes";

describe("consumer pricing-mode multipliers (shared with the Worker)", () => {
  it("defaults every advanced mode to 3× and keeps standard at exactly 1×", () => {
    expect(DEFAULT_ADVANCED_MODE_MULTIPLIER).toBe(3);
    expect(resolveModeMultiplier(null, "truthguard", "deep").multiplier).toBe(3);
    expect(resolveModeMultiplier(null, "learning", "exam").multiplier).toBe(3);
    expect(resolveModeMultiplier(null, "frontier", "simulation").multiplier).toBe(3);
    expect(resolveModeMultiplier(null, "chat", "deep").multiplier).toBe(3);
    expect(
      resolveModeMultiplier({ defaults: { deep: 9 } }, "truth_guard", "standard").multiplier,
    ).toBe(1);
  });

  it("uses feature override, then mode default, then built-in", () => {
    const config = { defaults: { deep: 4 }, features: { truth_guard: { deep: 2.5 } }, version: 7 };
    expect(resolveModeMultiplier(config, "truthguard", "deep")).toMatchObject({
      multiplier: 2.5,
      source: "feature",
      version: 7,
    });
    expect(resolveModeMultiplier(config, "lifematters", "deep")).toMatchObject({
      multiplier: 4,
      source: "default",
    });
    expect(resolveModeMultiplier(config, "learning", "exam")).toMatchObject({
      multiplier: 3,
      source: "builtin",
    });
  });

  it("never lets a feature select a mode outside its allowlist", () => {
    expect(allowedPricingMode("companion", "deep")).toBe("standard");
    expect(allowedPricingMode("learning_studio", "research")).toBe("standard");
    expect(resolveModeMultiplier({ defaults: { deep: 50 } }, "companion", "deep").multiplier).toBe(
      1,
    );
    expect(canonicalConsumerFeature("Life_Mathis")).toBe("life_matters");
  });

  it("ignores invalid stored multipliers and applies valid ones without float noise", () => {
    expect(resolveModeMultiplier({ defaults: { deep: 0.5 } }, "chat", "deep").multiplier).toBe(3);
    expect(resolveModeMultiplier({ defaults: { deep: 500 } }, "chat", "deep").multiplier).toBe(3);
    expect(applyModeMultiplier(0.1, 3)).toBe(0.3);
    expect(applyModeMultiplier(0.000005833333333333333, 3)).toBeCloseTo(0.0000175, 15);
    expect(applyModeMultiplier(-1, 3)).toBe(0);
  });

  it("validates administrator updates and increments the version", () => {
    const next = sanitizeModeMultiplierConfig(
      { defaults: { deep: 2 }, features: { learning_studio: { exam: 5 } } },
      { version: 3, defaults: { research: 4 } },
    );
    expect(next).toEqual({
      defaults: { deep: 2, research: 4 },
      features: { learning_studio: { exam: 5 } },
      version: 4,
    });
    expect(() => sanitizeModeMultiplierConfig({ defaults: { deep: 0 } }, null)).toThrow(
      /between 1 and 100/,
    );
    expect(() =>
      sanitizeModeMultiplierConfig({ features: { truth_guard: { deep: 101 } } }, null),
    ).toThrow(/between 1 and 100/);
  });
});

const mocks = vi.hoisted(() => ({ get: vi.fn(), rule: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminGetDoc: mocks.get, adminSetDoc: vi.fn() }));
vi.mock("@/lib/token-pricing.server", async () => {
  class PricingUnavailableError extends Error {}
  return { resolveTokenRule: mocks.rule, PricingUnavailableError };
});
vi.mock("@/lib/credits.server", () => ({ getBalance: vi.fn(), getPricing: vi.fn() }));

describe("priceProviderTokens applies the server-selected mode multiplier", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.get.mockReset();
    mocks.rule.mockReset();
    mocks.rule.mockResolvedValue({
      id: "luna",
      version: 2,
      inputCreditsPerToken: 0.001,
      cachedInputCreditsPerToken: 0.0001,
      outputCreditsPerToken: 0.002,
    });
  });

  it("charges standard requests at 1× and deep requests at the admin multiplier", async () => {
    mocks.get.mockResolvedValue({
      defaults: { deep: 3 },
      features: { truth_guard: { deep: 4 } },
      version: 2,
    });
    const { priceProviderTokens } = await import("./usage-billing.server");
    const base = await priceProviderTokens({
      model: "gpt-6-luna",
      provider: "openai",
      feature: "truthguard",
      inputTokens: 100,
      outputTokens: 50,
    });
    expect(base.credits).toBeCloseTo(0.2, 10);
    expect(base.modeMultiplier).toBe(1);
    const deep = await priceProviderTokens({
      model: "gpt-6-luna",
      provider: "openai",
      feature: "truthguard",
      inputTokens: 100,
      outputTokens: 50,
      consumerFeature: "truth_guard",
      pricingMode: "deep",
    });
    expect(deep.baseCredits).toBeCloseTo(0.2, 10);
    expect(deep.credits).toBeCloseTo(0.8, 10);
    expect(deep.modeMultiplier).toBe(4);
    expect(deep.pricingMode).toBe("deep");
  });

  it("falls back to the 3× default when no admin document exists", async () => {
    mocks.get.mockResolvedValue(null);
    const { priceProviderTokens } = await import("./usage-billing.server");
    const exam = await priceProviderTokens({
      model: "gpt-6-luna",
      provider: "openai",
      feature: "learning",
      inputTokens: 100,
      outputTokens: 50,
      consumerFeature: "learning_studio",
      pricingMode: "exam",
    });
    expect(exam.credits).toBeCloseTo(0.6, 10);
  });
});
