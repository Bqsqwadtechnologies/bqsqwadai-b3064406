import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({
  adminGetDoc: mocks.get,
  adminSetDoc: mocks.set,
  adminListDocs: mocks.list,
}));

import { featurePrice, seedAdminPricingDefaults } from "./feature-pricing.server";

beforeEach(() => {
  vi.clearAllMocks();
  // The real adminSetDoc is async, so the stand-in must hand back a promise too.
  mocks.set.mockResolvedValue(undefined);
  mocks.list.mockResolvedValue([]);
});

describe("shared feature pricing", () => {
  it("returns the current administrator price without a fallback", async () => {
    mocks.get.mockResolvedValue({ creditCost: 3.75 });
    await expect(featurePrice("team_member_message")).resolves.toBe(3.75);
    expect(mocks.get).toHaveBeenCalledWith("adminAdvancedOptions/capability_team_member_message");
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("logs a missing price and fails closed instead of charging a default", async () => {
    mocks.get.mockResolvedValue(null);
    await expect(featurePrice("unconfigured_export")).rejects.toThrow("price_not_configured");
    expect(mocks.set).toHaveBeenCalledWith("adminAlerts/missingPrice_unconfigured_export", expect.objectContaining({
      type: "missing_feature_price",
      feature: "unconfigured_export",
      status: "open",
    }));
  });

  it("uses an administrator price change on the next call", async () => {
    // Resolve the idempotent seed phase before sequencing the two live price reads.
    mocks.get.mockResolvedValue({ creditCost: 1 });
    await seedAdminPricingDefaults();
    vi.clearAllMocks();
    mocks.get.mockResolvedValueOnce({ creditCost: 1.25 }).mockResolvedValueOnce({ creditCost: 4.5 });
    await expect(featurePrice("team_member_message")).resolves.toBe(1.25);
    await expect(featurePrice("team_member_message")).resolves.toBe(4.5);
  });

  it("migrates the legacy fixed image-generation price to zero because measured tokens are charged separately", async () => {
    mocks.list
      .mockResolvedValueOnce([
        { id: "image", operation: "image.generate", model: "*", status: "active", unit: "image", credits: 2.75, creditsPerUnit: 1, version: 4 },
      ])
      .mockResolvedValue([
        { id: "image", operation: "image.generate", model: "*", status: "active", unit: "none", credits: 0, creditsPerUnit: 0, version: 5 },
      ]);
    mocks.get.mockResolvedValue(null);
    await expect(featurePrice("image_generation")).resolves.toBe(0);
    expect(mocks.set).toHaveBeenCalledWith(
      "generationCostRules/image",
      expect.objectContaining({ operation: "image.generate", credits: 0, creditsPerUnit: 0, unit: "none" }),
    );
    expect(mocks.set).toHaveBeenCalledWith(
      "adminAdvancedOptions/capability_image_generation",
      expect.objectContaining({ creditCost: 0, billingMode: "token" }),
    );
  });

  it("maps Word and CSV generation to their canonical Admin Live Credit Pricing operations", async () => {
    mocks.list.mockResolvedValue([
      { id: "word", operation: "file.docx", status: "active", unit: "none", credits: 3, version: 2 },
      { id: "csv", operation: "file.csv", status: "active", unit: "none", credits: 1, version: 1 },
    ]);
    await expect(featurePrice("file_generation_docx")).resolves.toBe(3);
    await expect(featurePrice("file_generation_csv")).resolves.toBe(1);
  });

  it("calculates per-second and per-minute generation charges from the live rule", async () => {
    mocks.list.mockResolvedValue([
      { id: "video", operation: "video.generate", status: "active", unit: "second", credits: 0, creditsPerUnit: 0.1, version: 3 },
      { id: "music", operation: "music.render", status: "active", unit: "minute", credits: 0, creditsPerUnit: 6, version: 1 },
    ]);
    await expect(featurePrice("video_generation", 30)).resolves.toBe(3);
    await expect(featurePrice("music_render", 30)).resolves.toBe(3);
  });

  it("prices image edits from the same generation quality-tier rules", async () => {
    mocks.get.mockResolvedValue(null);
    mocks.list.mockResolvedValue([
      { id: "medium-square", operation: "image.generate.medium.square", model: "*", status: "active", unit: "none", credits: 0, creditsPerUnit: 0, version: 1 },
      { id: "high-rectangle", operation: "image.generate.high.rectangle", model: "*", status: "active", unit: "none", credits: 0, creditsPerUnit: 0, version: 1 },
    ]);
    await expect(featurePrice("image_edit", 0, undefined, "standard")).resolves.toBe(0);
    await expect(featurePrice("image_edit", 0, undefined, "hd")).resolves.toBe(0);
  });
});
