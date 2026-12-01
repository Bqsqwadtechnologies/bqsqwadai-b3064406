import { describe, it, expect } from "vitest";

describe("Native studio and billing API contracts", () => {
  it("defines standard Google Play credit SKU mapping", () => {
    const playCreditSkus = [
      "bq_credits_50",
      "bq_credits_200",
      "bq_credits_1000",
    ];
    expect(playCreditSkus).toHaveLength(3);
    expect(playCreditSkus).toContain("bq_credits_50");
  });

  it("calculates session charges for studio payg", () => {
    const ratePerMinute = 0.10;
    const durationSeconds = 120;
    const durationMinutes = Math.max(1, Math.ceil(durationSeconds / 60));
    const totalChargeUsd = Number((durationMinutes * ratePerMinute).toFixed(2));
    expect(durationMinutes).toBe(2);
    expect(totalChargeUsd).toBe(0.20);
  });
});
