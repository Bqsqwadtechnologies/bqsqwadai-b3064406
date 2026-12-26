import { describe, expect, it } from "vitest";
import {
  CODRON_PRICING_SCHEME,
  DEFAULT_CODRON_PRICING,
  mergeCodronPricing,
} from "./codron-pricing";

describe("BQ-Codron exact pricing", () => {
  it("charges the exact configured credit prices", () => {
    const i = DEFAULT_CODRON_PRICING.items;
    expect(i.sandbox_standard_minute.credits).toBe(0.3);
    expect(i.sandbox_performance_minute.credits).toBe(0.75);
    expect(i.sandbox_gpu_minute.credits).toBe(4);
    expect(i.workspace_create.credits).toBe(1.5);
    expect(i.preview_link.credits).toBe(0.75);
    expect(i.screenshot_preview.credits).toBe(0.1);
  });
  it("uses the exact BQ-Codron agent token rates", () => {
    const i = DEFAULT_CODRON_PRICING.items;
    expect(i.agent_input_token.credits).toBe(0.000025);
    expect(i.agent_cached_input_token.credits).toBe(0.0000025);
    expect(i.agent_output_token.credits).toBe(0.00015);
  });
  it("ignores prices saved under the old multiplier scheme", () => {
    const merged = mergeCodronPricing({ items: { preview_link: { credits: 2, enabled: false } } });
    expect(merged.items.preview_link.credits).toBe(0.75);
    expect(merged.items.preview_link.enabled).toBe(true);
  });
  it("ignores exact-v1 prices saved before the December 2026 price list", () => {
    const merged = mergeCodronPricing({
      scheme: "exact-v1",
      items: { sandbox_standard_minute: { credits: 0.15 } },
    });
    expect(merged.items.sandbox_standard_minute.credits).toBe(0.3);
  });
  it("applies exact admin prices and ignores invalid values", () => {
    const merged = mergeCodronPricing({
      scheme: CODRON_PRICING_SCHEME,
      items: {
        preview_link: { credits: 2, enabled: false },
        workspace_create: { credits: -1 },
      },
    });
    expect(merged.items.preview_link.credits).toBe(2);
    expect(merged.items.preview_link.enabled).toBe(false);
    expect(merged.items.workspace_create.credits).toBe(1.5);
  });
});
