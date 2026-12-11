import { describe, expect, it } from "vitest";
import {
  CODRON_MIN_SAVE_MARGIN,
  CODRON_PRICE_KEYS,
  CODRON_TARGET_MARGIN,
  DEFAULT_CODRON_PRICING,
  marginOf,
  mergeCodronPricing,
} from "./codron-pricing";

describe("BQ-Codron default pricing", () => {
  it("prices every item at least the target margin (6x) at the lowest net credit value", () => {
    for (const key of CODRON_PRICE_KEYS) {
      const item = DEFAULT_CODRON_PRICING.items[key];
      expect(marginOf(item, DEFAULT_CODRON_PRICING.netUsdPerCredit)).toBeGreaterThanOrEqual(
        CODRON_TARGET_MARGIN,
      );
    }
  });
  it("keeps defaults affordable: lower than the original 10x launch prices", () => {
    expect(DEFAULT_CODRON_PRICING.items.sandbox_standard_minute.credits).toBeLessThan(0.2);
    expect(DEFAULT_CODRON_PRICING.items.agent_output_token.credits).toBeLessThan(0.00251);
    expect(CODRON_TARGET_MARGIN).toBeGreaterThanOrEqual(CODRON_MIN_SAVE_MARGIN);
  });
  it("merges admin overrides and ignores invalid values", () => {
    const merged = mergeCodronPricing({
      items: { preview_link: { credits: 2, providerUsd: -1, enabled: false } },
    });
    expect(merged.items.preview_link.credits).toBe(2);
    expect(merged.items.preview_link.providerUsd).toBe(
      DEFAULT_CODRON_PRICING.items.preview_link.providerUsd,
    );
    expect(merged.items.preview_link.enabled).toBe(false);
  });
});
