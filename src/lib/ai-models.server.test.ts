import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({
  adminGetDoc: mocks.get,
  adminSetDoc: mocks.set,
}));

import { getAiModelConfig, saveAiModelConfig } from "./ai-models.server";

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
