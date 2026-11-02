import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({
  adminGetDoc: mocks.get,
  adminSetDoc: mocks.set,
}));

import { getAiModelConfig, saveAiModelConfig } from "./ai-models.server";
import { canUseModel } from "./ai-model-catalog";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue(null);
  mocks.set.mockResolvedValue(undefined);
});

describe("main-chat spend safety caps", () => {
  it("clamps legacy stored input and output limits to enforced ceilings", async () => {
    mocks.get.mockResolvedValue({
      metering: {
        maxRequestTokens: 104105,
        maxOutputTokens: 104105,
      },
    });

    const config = await getAiModelConfig(true);

    expect(config.metering.maxRequestTokens).toBe(8000);
    expect(config.metering.maxOutputTokens).toBe(512);
  });

  it("cannot save settings that raise the enforced token ceilings", async () => {
    const saved = await saveAiModelConfig({
      metering: {
        ...((await getAiModelConfig(true)).metering),
        maxRequestTokens: 104105,
        maxOutputTokens: 104105,
      },
    });

    expect(saved.metering.maxRequestTokens).toBe(8000);
    expect(saved.metering.maxOutputTokens).toBe(512);
    expect(mocks.set).toHaveBeenCalledWith(
      "config/aiModels",
      expect.objectContaining({
        metering: expect.objectContaining({
          maxRequestTokens: 8000,
          maxOutputTokens: 512,
        }),
      }),
    );
  });
});


describe("chat model credit eligibility", () => {
  const bq7 = { status: "active" as const, requiresPurchasedCredits: false, allowFreeCredit: true };
  const codron = { status: "active" as const, requiresPurchasedCredits: true, allowFreeCredit: false };

  it("allows BQ-7-Star to use the daily free allowance", () => {
    expect(canUseModel({ balance: 1, hasPurchasedCredits: false }, bq7)).toEqual({ ok: true });
  });

  it("does not let the daily free allowance unlock BQ-Codron", () => {
    expect(canUseModel({ balance: 1, hasPurchasedCredits: false }, codron)).toEqual({
      ok: false,
      reason: "purchased_credits_required",
    });
  });

  it("rejects inactive models before checking balance", () => {
    expect(canUseModel({ balance: 10, hasPurchasedCredits: true }, { ...codron, status: "inactive" })).toEqual({
      ok: false,
      reason: "model_unavailable",
    });
  });

  it("distinguishes an exhausted purchased balance", () => {
    expect(canUseModel({ balance: 0, hasPurchasedCredits: true }, codron)).toEqual({
      ok: false,
      reason: "out_of_credits",
    });
  });
});
