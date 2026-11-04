import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ list: vi.fn(), set: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminListDocs: mocks.list, adminSetDoc: mocks.set, adminGetDoc: mocks.get, adminDeleteDoc: vi.fn() }));
vi.mock("@/lib/business.server", () => ({ newId: () => "new-rate" }));
import { chargeForGeneration, listGenerationRules, listTokenRules, saveTokenRule, resolveTokenRule } from "./token-pricing.server";
import type { TokenRule } from "./token-pricing";

const rate: TokenRule = { id: "", model: "specific-model", provider: "openai", inputCreditsPer1k: 0, outputCreditsPer1k: 0, minimumCredits: 0, status: "active", effectiveFrom: "", plans: [], features: [], version: 1, updatedAt: "" };
beforeEach(() => { vi.clearAllMocks(); mocks.list.mockResolvedValue([]); mocks.set.mockResolvedValue(undefined); mocks.get.mockResolvedValue(null); });
describe("admin provider rates and separate search prices", () => {
  it("seeds exact GPT-6 and GPT-5.6 per-token customer rates from $12 per 100 credits at 7x", async () => {
    await listTokenRules();
    const gpt6 = mocks.set.mock.calls.find(([path]) => path === "tokenPricingRules/default-openai-gpt-6-luna")?.[1] as TokenRule | undefined;
    const gpt56 = mocks.set.mock.calls.find(([path]) => path === "tokenPricingRules/default-openai-gpt-5-6-luna")?.[1] as TokenRule | undefined;
    expect(gpt6?.inputCreditsPerToken).toBeCloseTo(0.000005833333333333334, 15);
    expect(gpt6?.cachedInputCreditsPerToken).toBeCloseTo(0.0000005833333333333334, 15);
    expect(gpt6?.outputCreditsPerToken).toBeCloseTo(0.000029166666666666667, 15);
    expect(gpt56?.inputCreditsPerToken).toBeCloseTo(0.000011666666666666668, 15);
    expect(gpt56?.cachedInputCreditsPerToken).toBeCloseTo(0.0000011666666666666668, 15);
    expect(gpt56?.outputCreditsPerToken).toBeCloseTo(0.00007, 15);
  });
  it("allows active customer credit rates without requiring provider USD costs", async () => {
    const saved = await saveTokenRule({ ...rate, cachedInputCreditsPer1k: 0.0000001 });
    expect(saved.inputCreditsPer1k).toBe(0);
    expect(saved.cachedInputCreditsPer1k).toBe(0.0000001);
    expect(saved.outputCreditsPer1k).toBe(0);
    expect(saved.inputCreditsPerToken).toBe(0);
    expect(saved.cachedInputCreditsPerToken).toBeCloseTo(0.0000000001, 15);
    expect(saved.outputCreditsPerToken).toBe(0);
    expect(mocks.set).toHaveBeenCalledTimes(1);
  });
  it("selects separate free and paid rules for the same model", async () => {
    mocks.list.mockResolvedValue([
      { id: "legacy", model: "specific-model", provider: "openai", status: "active", inputCreditsPerToken: 0.0001, cachedInputCreditsPerToken: 0.00001, outputCreditsPerToken: 0.0002, minimumCredits: 0, version: 1 },
      { id: "free", model: "specific-model", provider: "openai", customerClass: "free", status: "active", inputCreditsPerToken: 0, cachedInputCreditsPerToken: 0, outputCreditsPerToken: 0, minimumCredits: 0, version: 1 },
      { id: "paid", model: "specific-model", provider: "openai", customerClass: "paid", status: "active", inputCreditsPerToken: 0.0003, cachedInputCreditsPerToken: 0.00003, outputCreditsPerToken: 0.0006, minimumCredits: 0, version: 1 },
    ]);
    expect((await resolveTokenRule({ model: "specific-model", provider: "openai", customerClass: "free" }))?.id).toBe("free");
    expect((await resolveTokenRule({ model: "specific-model", provider: "openai", customerClass: "paid" }))?.id).toBe("paid");
  });
  it("persists the selected free or paid customer class", async () => {
    const saved = await saveTokenRule({
      ...rate,
      id: "",
      customerClass: "paid",
      inputCreditsPerToken: 0.000001,
      cachedInputCreditsPerToken: 0.0000001,
      outputCreditsPerToken: 0.000002,
    });
    expect(saved.customerClass).toBe("paid");
    expect(mocks.set).toHaveBeenCalledWith(
      expect.stringMatching(/^tokenPricingRules\//),
      expect.objectContaining({ customerClass: "paid" }),
    );
  });
  it("preserves explicitly entered provider costs", async () => {
    const saved = await saveTokenRule({ ...rate, inputUsdPerMillion: 0.05, outputUsdPerMillion: 0.25, cachedInputUsdPerMillion: 0.005 });
    expect(saved.inputUsdPerMillion).toBe(0.05);
    expect(saved.outputUsdPerMillion).toBe(0.25);
    expect(saved.cachedInputUsdPerMillion).toBe(0.005);
  });
  it("fails closed when standard search has no central admin price", async () => {
    await expect(chargeForGeneration("web.search")).rejects.toThrow("Configure it in Admin Live Credit Pricing");
  });
  it("seeds one canonical seven-credit deep research rule and capability price", async () => {
    await listGenerationRules();
    expect(mocks.set).toHaveBeenCalledWith(
      "generationCostRules/default-web-research",
      expect.objectContaining({ operation: "web.research", model: "*", credits: 7, creditsPerUnit: 0, unit: "none", status: "active" }),
    );
    expect(mocks.set).toHaveBeenCalledWith(
      "adminAdvancedOptions/capability_deep_research",
      expect.objectContaining({ name: "deep_research", creditCost: 7 }),
    );
  });
  it("seeds GPT Image text and image-modality customer rates per token", async () => {
    await listTokenRules();
    const image = mocks.set.mock.calls.find(([path]) => path === "tokenPricingRules/default-openai-gpt-image-2-5-sunburst")?.[1] as TokenRule | undefined;
    expect(image?.inputCreditsPerToken).toBeCloseTo(0.0002916666666666667, 15);
    expect(image?.cachedInputCreditsPerToken).toBeCloseTo(0.00007291666666666667, 15);
    expect(image?.inputImageCreditsPerToken).toBeCloseTo(0.0004666666666666667, 15);
    expect(image?.outputImageCreditsPerToken).toBeCloseTo(0.00175, 15);
    expect(image?.inputUsdPerToken).toBe(0.000005);
    expect(image?.cachedInputUsdPerToken).toBe(0.00000125);
    expect(image?.inputImageUsdPerToken).toBe(0.000008);
    expect(image?.outputImageUsdPerToken).toBe(0.00003);
    expect(image?.inputImageUsdPerMillion).toBe(8);
    expect(image?.outputImageUsdPerMillion).toBe(30);
    expect(mocks.set).toHaveBeenCalledWith(
      "adminAdvancedOptions/bq_gpt_image_2_5_token_pricing_v2",
      expect.objectContaining({ applied: true, version: 2 }),
    );
  });
  it("preserves seven decimal places for generation credit prices", async () => {
    mocks.list.mockResolvedValue([{ id: "tiny-image", operation: "image.generate", status: "active", credits: 0.0000001, creditsPerUnit: 0, version: 1 }]);
    expect(await chargeForGeneration("image.generate")).toEqual({ credits: 0.0000001, ruleVersion: "tiny-image:v1" });
  });
  it("respects an administrator's zero-credit search price", async () => {
    mocks.list.mockResolvedValue([{ id: "search", operation: "web.search", status: "active", credits: 0, creditsPerUnit: 0, version: 3 }]);
    expect(await chargeForGeneration("web.search")).toEqual({ credits: 0, ruleVersion: "search:v3" });
  });
  it("never restores defaults over a disabled search rule", async () => {
    mocks.list.mockResolvedValue([{ id: "search", operation: "web.search", status: "inactive" }]);
    await expect(chargeForGeneration("web.search")).rejects.toThrow("No active cost");
  });
});