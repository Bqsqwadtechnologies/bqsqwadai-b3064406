import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({
  adminGetDoc: mocks.get,
  adminSetDoc: mocks.set,
}));

import { featurePrice, seedAdminPricingDefaults } from "./feature-pricing.server";

beforeEach(() => {
  vi.clearAllMocks();
  // The real adminSetDoc is async, so the stand-in must hand back a promise too.
  mocks.set.mockResolvedValue(undefined);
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
});
