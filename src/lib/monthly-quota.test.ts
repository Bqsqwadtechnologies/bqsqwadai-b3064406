import { describe, expect, it } from "vitest";
import {
  calculateQuotaApplication,
  getQuotaMonthKey,
  MONTHLY_FREE_QUOTAS,
  TURN_TOKEN_CAPS,
} from "./monthly-quota";
import { getQuotaDocPath } from "./monthly-quota.server";

describe("monthly quota and turn cap engine", () => {
  it("formats monthly quota doc path under userMonthlyQuotas/{uid}_{YYYY_MM}", () => {
    const testDate = new Date("2026-12-03T10:00:00Z");
    expect(getQuotaMonthKey(testDate)).toBe("2026_12");
    expect(getQuotaDocPath("user_abc123", testDate)).toBe("userMonthlyQuotas/user_abc123_2026_12");
  });

  it("configures Life Mathis with 500 input and 600 output free monthly tokens", () => {
    expect(MONTHLY_FREE_QUOTAS.lifematters.freeInputTokens).toBe(500);
    expect(MONTHLY_FREE_QUOTAS.lifematters.freeOutputTokens).toBe(600);
  });

  it("configures Learning Studio with 1,000 input and 1,500 output free monthly tokens", () => {
    expect(MONTHLY_FREE_QUOTAS.learning.freeInputTokens).toBe(1000);
    expect(MONTHLY_FREE_QUOTAS.learning.freeOutputTokens).toBe(1500);
  });

  it("configures AI Companion turn cap with 2,000 input and 1,000 output tokens", () => {
    expect(TURN_TOKEN_CAPS.companion.maxInputTokens).toBe(2000);
    expect(TURN_TOKEN_CAPS.companion.maxOutputTokens).toBe(1000);
  });

  it("allocates full turn to free quota when within Life Mathis monthly limit", () => {
    const result = calculateQuotaApplication({
      feature: "lifematters",
      inputTokens: 200,
      outputTokens: 300,
      currentFreeInputUsed: 0,
      currentFreeOutputUsed: 0,
    });

    expect(result.freeInputTokens).toBe(200);
    expect(result.freeOutputTokens).toBe(300);
    expect(result.billableInputTokens).toBe(0);
    expect(result.billableOutputTokens).toBe(0);
    expect(result.isFreeQuotaActive).toBe(true);
    expect(result.remainingFreeInputAfter).toBe(300);
    expect(result.remainingFreeOutputAfter).toBe(300);
  });

  it("splits usage between free quota and billable tokens when Life Mathis limit is exceeded", () => {
    const result = calculateQuotaApplication({
      feature: "lifematters",
      inputTokens: 600,
      outputTokens: 750,
      currentFreeInputUsed: 400,
      currentFreeOutputUsed: 500,
    });

    // 500 - 400 = 100 free input remaining
    expect(result.freeInputTokens).toBe(100);
    expect(result.billableInputTokens).toBe(500);

    // 600 - 500 = 100 free output remaining
    expect(result.freeOutputTokens).toBe(100);
    expect(result.billableOutputTokens).toBe(650);

    expect(result.newFreeInputUsed).toBe(500);
    expect(result.newFreeOutputUsed).toBe(600);
    expect(result.remainingFreeInputAfter).toBe(0);
    expect(result.remainingFreeOutputAfter).toBe(0);
  });

  it("allocates 100% billable when free quota is fully exhausted", () => {
    const result = calculateQuotaApplication({
      feature: "learning",
      inputTokens: 300,
      outputTokens: 400,
      currentFreeInputUsed: 1000,
      currentFreeOutputUsed: 1500,
    });

    expect(result.freeInputTokens).toBe(0);
    expect(result.freeOutputTokens).toBe(0);
    expect(result.billableInputTokens).toBe(300);
    expect(result.billableOutputTokens).toBe(400);
    expect(result.remainingFreeInputAfter).toBe(0);
    expect(result.remainingFreeOutputAfter).toBe(0);
  });
});
