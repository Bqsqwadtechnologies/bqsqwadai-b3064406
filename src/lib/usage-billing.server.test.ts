import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), resolve: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminGetDoc: mocks.get, adminSetDoc: mocks.set, adminListDocs: mocks.list }));
vi.mock("@/lib/credits.server", () => ({ getBalance: vi.fn(), getPricing: vi.fn() }));
vi.mock("@/lib/token-pricing.server", () => ({ resolveTokenRule: mocks.resolve, PricingUnavailableError: class extends Error {} }));
import { priceProviderTokens, saveUsageBillingPolicy } from "./usage-billing.server";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue(null);
  mocks.set.mockResolvedValue(undefined);
  mocks.resolve.mockImplementation(async ({ provider }: { provider: string }) => ({ id: "rate", version: 1, inputUsdPerMillion: provider === "openai" ? 0.05 : 0.2, outputUsdPerMillion: provider === "openai" ? 0.25 : 0.8, cachedInputUsdPerMillion: 0.005, inputImageUsdPerMillion: 4, outputImageUsdPerMillion: 15 }));
});
describe("central provider calculation", () => {
  it("charges OpenAI reference input and output rates", async () => {
    const result = await priceProviderTokens({ model: "gpt-reference", feature: "chat", inputTokens: 1_000_000, outputTokens: 1_000_000 });
    expect(result.providerCostUsd).toBe(0.3);
    expect(result.credits).toBe(17.5146);
    expect(result.policy.usdPerCredit).toBe(0.1199);
  });
  it("uses Gemini's own costs, not OpenAI's", async () => {
    const result = await priceProviderTokens({ model: "gemini-reference", feature: "chat", inputTokens: 1_000_000, outputTokens: 1_000_000 });
    expect(result.providerCostUsd).toBe(1);
    expect(result.credits).toBe(58.38198);
  });
  it("counts cached input once at the cached rate", async () => {
    const result = await priceProviderTokens({ model: "gpt-reference", feature: "chat", inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 1_000_000 });
    expect(result.providerCostUsd).toBe(0.005);
    expect(result.credits).toBe(0.29191);
  });
  it("prices image input/output separately from text", async () => {
    const result = await priceProviderTokens({ model: "gpt-image-1", feature: "image", inputTokens: 1_000_000, outputTokens: 0, inputImageTokens: 1_000_000, outputImageTokens: 1_000_000 });
    expect(result.providerCostUsd).toBe(19.05);
    expect(result.credits).toBe(1112.17681);
  });
  it("refuses missing provider costs", async () => {
    mocks.resolve.mockResolvedValue(null);
    await expect(priceProviderTokens({ model: "unknown", feature: "chat", inputTokens: 10, outputTokens: 10 })).rejects.toThrow("not configured");
  });
  it("percentage saves cannot rewrite provider rates", async () => {
    await saveUsageBillingPolicy({ markupPercent: 600, feePercent: 0, usdPerCredit: 0.1199 });
    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(mocks.set.mock.calls[0][0]).toBe("config/usageBilling");
    expect(mocks.resolve).not.toHaveBeenCalled();
  });
});