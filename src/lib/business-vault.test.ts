import { describe, expect, it } from "vitest";
import {
  businessIngressAllowed,
  canApproveVaultExport,
  redactForVault,
  storageMeterView,
} from "./business-vault.server";

describe("business vault security and metering", () => {
  it("blocks expired or invalid entitlements", () => {
    expect(
      businessIngressAllowed({
        state: "active",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }).allowed,
    ).toBe(false);
    expect(businessIngressAllowed({ state: "active", expiresAt: "not-a-date" }).allowed).toBe(false);
  });

  it("allows active future expiry", () => {
    expect(
      businessIngressAllowed({
        state: "active",
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      }).allowed,
    ).toBe(true);
  });

  it("offers add-ons only for active plans with a real quota near threshold", () => {
    const meter = storageMeterView({ planQuotaBytes: 100, usedBytes: 95, addOnBytes: 0 }, true);
    expect(meter.showAddonOffer).toBe(true);
    expect(storageMeterView({ planQuotaBytes: 100, usedBytes: 95 }, false).showAddonOffer).toBe(false);
    expect(storageMeterView({ usedBytes: 999 }, true).showAddonOffer).toBe(false);
  });

  it("clamps malformed storage values instead of producing negative or infinite usage", () => {
    const meter = storageMeterView({
      planQuotaBytes: -10,
      addOnBytes: Number.POSITIVE_INFINITY,
      usedBytes: -5,
      addonOfferThresholdPct: Number.NaN,
    }, true);
    expect(meter.usedBytes).toBe(0);
    expect(meter.totalBytes).toBe(0);
    expect(meter.percent).toBe(0);
    expect(meter.showAddonOffer).toBe(false);
  });

  it("requires a different admin and an unexpired pending request", () => {
    const pending = {
      status: "pending_approval",
      requesterUid: "admin-a",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    expect(canApproveVaultExport(pending, "admin-b").allowed).toBe(true);
    expect(canApproveVaultExport(pending, "admin-a")).toEqual({
      allowed: false,
      reason: "second_admin_required",
    });
    expect(canApproveVaultExport({ ...pending, status: "approved" }, "admin-b").allowed).toBe(false);
    expect(canApproveVaultExport({
      ...pending,
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    }, "admin-b")).toEqual({ allowed: false, reason: "expired" });
  });

  it("redacts card numbers", () => {
    expect(redactForVault("4111111111111111")).toContain("[card]");
  });
});
