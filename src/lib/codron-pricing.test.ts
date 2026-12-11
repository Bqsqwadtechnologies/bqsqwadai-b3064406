import { describe, expect, it } from "vitest";
import {
  CODRON_PRICING_SCHEME,
  DEFAULT_CODRON_PRICING,
  mergeCodronPricing,
} from "./codron-pricing";

describe("BQ-Codron exact pricing", () => {
  it("charges the exact configured credit prices", () => {
    const i = DEFAULT_CODRON_PRICING.items;
    expect(i.sandbox_standard_minute.credits).toBe(0.15);
    expect(i.sandbox_performance_minute.credits).toBe(0.3);
    expect(i.sandbox_gpu_minute.credits).toBe(0.75);
    expect(i.workspace_create.credits).toBe(0.5);
    expect(i.preview_link.credits).toBe(0.25);
  });
  it("uses the canonical BQ-Codron token rates (no multiplier)", () => {
    const i = DEFAULT_CODRON_PRICING.items;
    expect(i.agent_input_token.credits).toBe(0.000011666666666666668);
    expect(i.agent_cached_input_token.credits).toBe(0.0000011666666666666668);
    expect(i.agent_output_token.credits).toBe(0.00007);
  });
  it("ignores prices saved under the old multiplier scheme", () => {
    const merged = mergeCodronPricing({ items: { preview_link: { credits: 2, enabled: false } } });
    expect(merged.items.preview_link.credits).toBe(0.25);
    expect(merged.items.preview_link.enabled).toBe(true);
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
    expect(merged.items.workspace_create.credits).toBe(0.5);
  });
});
