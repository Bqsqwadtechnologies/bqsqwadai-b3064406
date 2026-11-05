import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ set: vi.fn(), listRules: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminSetDoc: mocks.set }));
vi.mock("@/lib/token-pricing.server", () => ({ listGenerationRules: mocks.listRules }));

import { featurePrice, seedAdminPricingDefaults } from "./feature-pricing.server";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.set.mockResolvedValue(undefined);
  mocks.listRules.mockResolvedValue([]);
});

describe("shared generation pricing", () => {
  it("reads the current fixed credit amount from generationCostRules", async () => {
    mocks.listRules.mockResolvedValue([
      { id: "team-message", operation: "team.member_message", status: "active", unit: "none", credits: 0, creditsPerUnit: 0, version: 5 },
    ]);
    await expect(featurePrice("team_member_message")).resolves.toBe(0);
    expect(mocks.listRules).toHaveBeenCalledOnce();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("logs a missing rule and fails closed", async () => {
    await expect(featurePrice("unconfigured_export")).rejects.toThrow("price_not_configured");
    expect(mocks.set).toHaveBeenCalledWith("adminAlerts/missingPrice_unconfigured_export", expect.objectContaining({
      type: "missing_feature_price", feature: "unconfigured_export", status: "open",
    }));
  });

  it("reads a changed administrator price on the next request", async () => {
    mocks.listRules
      .mockResolvedValueOnce([{ id: "team-message", operation: "team.member_message", status: "active", unit: "none", credits: 0, creditsPerUnit: 0, version: 5 }])
      .mockResolvedValueOnce([{ id: "team-message", operation: "team.member_message", status: "active", unit: "none", credits: 0.25, creditsPerUnit: 0, version: 6 }]);
    await expect(featurePrice("team_member_message")).resolves.toBe(0);
    await expect(featurePrice("team_member_message")).resolves.toBe(0.25);
  });

  it("keeps image generation and image editing token-metered with no flat charge", async () => {
    await expect(featurePrice("image_generation")).resolves.toBe(0);
    await expect(featurePrice("image_edit")).resolves.toBe(0);
    expect(mocks.listRules).not.toHaveBeenCalled();
  });

  it("maps Word and CSV generation to their canonical operations", async () => {
    mocks.listRules.mockResolvedValue([
      { id: "word", operation: "file.docx", status: "active", unit: "page", credits: 0, creditsPerUnit: 0.3, version: 5 },
      { id: "csv", operation: "file.csv", status: "active", unit: "file", credits: 0, creditsPerUnit: 0.15, version: 5 },
    ]);
    await expect(featurePrice("file_generation_docx", 4)).resolves.toBeCloseTo(1.2);
    await expect(featurePrice("file_generation_csv", 1)).resolves.toBeCloseTo(0.15);
  });

  it("calculates per-second and per-minute charges from the live rule", async () => {
    mocks.listRules.mockResolvedValue([
      { id: "video", operation: "video.generate", status: "active", unit: "second", credits: 0, creditsPerUnit: 87.573, version: 5 },
      { id: "music", operation: "music.render", status: "active", unit: "minute", credits: 0, creditsPerUnit: 18, version: 5 },
    ]);
    await expect(featurePrice("video_generation", 8)).resolves.toBeCloseTo(700.584);
    await expect(featurePrice("music_render", 30)).resolves.toBeCloseTo(9);
  });

  it("does not seed a second pricing source from the website", async () => {
    await expect(seedAdminPricingDefaults()).resolves.toBeUndefined();
    expect(mocks.set).not.toHaveBeenCalled();
  });
});
