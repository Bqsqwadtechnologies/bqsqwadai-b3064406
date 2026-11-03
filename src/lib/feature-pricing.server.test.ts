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
    await expect(featurePrice("image_generation")).resolves.toBe(3.75);
    expect(mocks.get).toHaveBeenCalledWith("adminAdvancedOptions/capability_image_generation");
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
    await expect(featurePrice("image_generation")).resolves.toBe(1.25);
    await expect(featurePrice("image_generation")).resolves.toBe(4.5);
  });

  it("uses the Admin Live Credit Pricing generation rule before the legacy capability value", async () => {
    mocks.list.mockResolvedValue([
      { id: "image", operation: "image.generate", status: "active", unit: "none", credits: 2.75, version: 4 },
    ]);
    mocks.get.mockResolvedValue({ creditCost: 1.5 });
    await expect(featurePrice("image_generation")).resolves.toBe(2.75);
    expect(mocks.set).toHaveBeenCalledWith(
      "adminAdvancedOptions/capability_image_generation",
      expect.objectContaining({ creditCost: 2.75, pricingRuleId: "image", pricingRuleVersion: 4 }),
    );
  });
});
