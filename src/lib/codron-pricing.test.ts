import { describe, expect, it } from "vitest";
import { CODRON_PRICE_KEYS, CODRON_TARGET_MARGIN, DEFAULT_CODRON_PRICING, marginOf, mergeCodronPricing } from "./codron-pricing";

describe("BQ-Codron default pricing", () => {
  it("prices every item at least 10x provider cost at the lowest net credit value", () => {
    for (const key of CODRON_PRICE_KEYS) {
      const item = DEFAULT_CODRON_PRICING.items[key];
      expect(marginOf(item, DEFAULT_CODRON_PRICING.netUsdPerCredit)).toBeGreaterThanOrEqual(CODRON_TARGET_MARGIN);
    }
  });
  it("merges admin overrides and ignores invalid values", () => {
    const merged = mergeCodronPricing({ items: { preview_link: { credits: 2, providerUsd: -1, enabled: false } } });
    expect(merged.items.preview_link.credits).toBe(2);
    expect(merged.items.preview_link.providerUsd).toBe(DEFAULT_CODRON_PRICING.items.preview_link.providerUsd);
    expect(merged.items.preview_link.enabled).toBe(false);
  });
});
