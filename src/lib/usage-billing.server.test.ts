import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), resolve: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminGetDoc: mocks.get, adminSetDoc: mocks.set, adminListDocs: mocks.list }));
vi.mock("@/lib/credits.server", () => ({ getBalance: vi.fn(), getPricing: vi.fn() }));
vi.mock("@/lib/token-pricing.server", () => ({ resolveTokenRule: mocks.resolve, PricingUnavailableError: class extends Error {} }));
import { priceProviderTokens } from "./usage-billing.server";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue(null);
  mocks.set.mockResolvedValue(undefined);
  mocks.resolve.mockImplementation(async ({ provider }: { provider: string }) => ({
    id: "rate",
    version: 1,
    provider,
    model: "*",
    status: "active",
    inputCreditsPer1k: provider === "openai" ? 0.03 : 0.1,
    cachedInputCreditsPer1k: 0.003,
    outputCreditsPer1k: provider === "openai" ? 0.24 : 0.8,
    inputUsdPerMillion: provider === "openai" ? 0.05 : 0.2,
    outputUsdPerMillion: provider === "openai" ? 0.25 : 0.8,
    cachedInputUsdPerMillion: 0.005,
    minimumCredits: 0,
    plans: [],
    features: [],
    effectiveFrom: "",
    updatedAt: "",
  }));
});

describe("customer-configured token credit pricing", () => {
  it("charges the admin-configured input and output credit rates, not provider USD cost", async () => {
    const result = await priceProviderTokens({ model: "gpt-reference", feature: "chat", inputTokens: 1_000_000, outputTokens: 1_000_000 });
    expect(result.credits).toBe(270);
    expect(result.providerCostUsd).toBe(0.3);
    expect(result.ruleVersion).toBe("rate:v1");
  });

  it("uses the matching provider/model's own customer credit rates", async () => {
    const result = await priceProviderTokens({ model: "gemini-reference", feature: "chat", inputTokens: 1_000_000, outputTokens: 1_000_000 });
    expect(result.credits).toBe(900);
    expect(result.providerCostUsd).toBe(1);
  });

  it("counts cached input once at the separately configured cached credit rate", async () => {
    const result = await priceProviderTokens({ model: "gpt-reference", feature: "chat", inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 1_000_000 });
    expect(result.credits).toBe(3);
    expect(result.providerCostUsd).toBe(0.005);
  });

  it("preserves seven decimal places for small configured credit rates", async () => {
    mocks.resolve.mockResolvedValue({
      id: "tiny-rate", version: 1, inputCreditsPer1k: 0.0000001,
      cachedInputCreditsPer1k: 0, outputCreditsPer1k: 0,
    });
    const result = await priceProviderTokens({ model: "gpt-reference", feature: "chat", inputTokens: 1_000, outputTokens: 0 });
    expect(result.credits).toBe(0.0000001);
  });

  it("charges configured credits when private provider USD rates are omitted", async () => {
    mocks.resolve.mockResolvedValue({
      id: "credit-only", version: 1,
      inputCreditsPer1k: 0.02, cachedInputCreditsPer1k: 0.001, outputCreditsPer1k: 0.1,
      minimumCredits: 0,
    });
    const result = await priceProviderTokens({
      model: "gpt-reference", feature: "chat", inputTokens: 1_000, outputTokens: 100,
    });
    expect(result.credits).toBe(0.03);
    expect(result.providerCostUsd).toBe(0);
  });

  it("allows an explicitly configured zero credit rate without a minimum charge", async () => {
    mocks.resolve.mockResolvedValue({
      id: "free-rate", version: 1, inputCreditsPer1k: 0,
      cachedInputCreditsPer1k: 0, outputCreditsPer1k: 0, minimumCredits: 0,
    });
    const result = await priceProviderTokens({ model: "gpt-reference", feature: "chat", inputTokens: 10_000, outputTokens: 10_000 });
    expect(result.credits).toBe(0);
  });

  it("refuses when no matching customer pricing rule exists", async () => {
    mocks.resolve.mockResolvedValue(null);
    await expect(priceProviderTokens({ model: "unknown", feature: "chat", inputTokens: 10, outputTokens: 10 })).rejects.toThrow("not configured");
  });

  it("settles audio and image tokens at separate configured customer rates without double charging", async () => {
    mocks.resolve.mockResolvedValue({
      id: "multimodal-rate", version: 2,
      inputCreditsPer1k: 0.03, cachedInputCreditsPer1k: 0.003, outputCreditsPer1k: 0.24,
      inputImageCreditsPerToken: 0.0005, outputImageCreditsPerToken: 0,
      inputAudioCreditsPerToken: 0, outputAudioCreditsPerToken: 0.0008,
      inputUsdPerMillion: 0.05, outputUsdPerMillion: 0.25, cachedInputUsdPerMillion: 0.005,
      inputImageUsdPerMillion: 1, outputAudioUsdPerMillion: 0.5, minimumCredits: 0,
    });
    const result = await priceProviderTokens({
      model: "gpt-reference", feature: "live-camera",
      inputTokens: 1_000, cachedInputTokens: 100, outputTokens: 500,
      inputImageTokens: 200, audioOutputTokens: 50,
    });
    expect(result.credits).toBeCloseTo(0.2693, 7);
    expect(result.providerCostUsd).toBeCloseTo(0.000373, 9);
  });

  it("fails closed when a provider reports a modality with no customer credit rate", async () => {
    mocks.resolve.mockResolvedValue({
      id: "text-only", version: 1,
      inputCreditsPer1k: 0.03, cachedInputCreditsPer1k: 0.003, outputCreditsPer1k: 0.24,
      minimumCredits: 0,
    });
    await expect(priceProviderTokens({
      model: "gpt-reference", feature: "live-camera",
      inputTokens: 100, outputTokens: 20, inputImageTokens: 40,
    })).rejects.toThrow("input image tokens");
  });

});
