import { describe, expect, it } from "vitest";
import { businessIngressAllowed, redactForVault, storageMeterView } from "./business-vault.server";

describe("business vault P0", () => {
  it("blocks expired entitlements", () => {
    expect(
      businessIngressAllowed({
        state: "active",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }).allowed,
    ).toBe(false);
  });

  it("allows active future expiry", () => {
    expect(
      businessIngressAllowed({
        state: "active",
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      }).allowed,
    ).toBe(true);
  });

  it("addon only when active and near quota", () => {
    const m = storageMeterView({ planQuotaBytes: 100, usedBytes: 95, addOnBytes: 0 }, true);
    expect(m.showAddonOffer).toBe(true);
    expect(storageMeterView({ planQuotaBytes: 100, usedBytes: 95 }, false).showAddonOffer).toBe(false);
  });

  it("redacts card numbers", () => {
    expect(redactForVault("4111111111111111")).toContain("[card]");
  });
});
