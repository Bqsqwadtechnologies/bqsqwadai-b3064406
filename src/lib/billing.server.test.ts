import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/firebase-admin.server", () => ({
  adminGetDoc: mocks.get,
  adminSetDoc: mocks.set,
  adminQuery: vi.fn(),
}));
vi.mock("./audit.server", () => ({ logAudit: mocks.audit }));

import { activateCompanion, cancelModule } from "./billing.server";

const NOW = new Date("2026-11-22T10:00:00.000Z");
const DAY = 86_400_000;

function paidInput(overrides: Partial<Parameters<typeof activateCompanion>[0]> = {}) {
  return {
    uid: "user-1",
    email: "user@example.com",
    planId: "companion_plus",
    cycle: "monthly" as const,
    amount: 10,
    currency: "USD",
    reference: "reference-1",
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mocks.get.mockReset();
  mocks.set.mockReset();
  mocks.audit.mockReset();
});

afterEach(() => vi.useRealTimers());

describe("Companion subscription periods", () => {
  it("starts a paid upgrade from today instead of the free plan's 100-year expiry", async () => {
    mocks.get.mockResolvedValue({
      planId: "companion_free",
      startedAt: "2020-01-01T00:00:00.000Z",
      expiresAt: "2120-01-01T00:00:00.000Z",
      status: "active",
    });

    await activateCompanion(paidInput());

    const saved = mocks.set.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(saved.expiresAt).toBe(new Date(NOW.getTime() + 30 * DAY).toISOString());
    expect(saved.startedAt).toBe(NOW.toISOString());
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: "billing.subscription.activated",
    }));
  });

  it("treats companionfree (without underscore) as free plan upgrade resetting base to now", async () => {
    mocks.get.mockResolvedValue({
      planId: "companionfree",
      startedAt: "2020-01-01T00:00:00.000Z",
      expiresAt: "2120-01-01T00:00:00.000Z",
      status: "active",
    });

    await activateCompanion(paidInput());

    const saved = mocks.set.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(saved.expiresAt).toBe(new Date(NOW.getTime() + 30 * DAY).toISOString());
    expect(saved.startedAt).toBe(NOW.toISOString());
  });

  it("treats >5 years century expiry as free lifetime resetting base to now even with other planId", async () => {
    mocks.get.mockResolvedValue({
      planId: "legacy_custom",
      startedAt: "2020-01-01T00:00:00.000Z",
      expiresAt: new Date(NOW.getTime() + 10 * 365 * DAY).toISOString(),
      status: "active",
    });

    await activateCompanion(paidInput());

    const saved = mocks.set.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(saved.expiresAt).toBe(new Date(NOW.getTime() + 30 * DAY).toISOString());
    expect(saved.startedAt).toBe(NOW.toISOString());
  });

  it("still adds a renewal to the remaining time on an active paid plan", async () => {
    const paidExpiry = new Date(NOW.getTime() + 10 * DAY).toISOString();
    mocks.get.mockResolvedValue({
      planId: "companion_plus",
      startedAt: "2026-11-01T10:00:00.000Z",
      expiresAt: paidExpiry,
      status: "active",
    });

    await activateCompanion(paidInput({ reference: "renewal-1" }));

    const saved = mocks.set.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(saved.expiresAt).toBe(new Date(NOW.getTime() + 40 * DAY).toISOString());
    expect(saved.startedAt).toBe("2026-11-01T10:00:00.000Z");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: "billing.subscription.renewed",
    }));
  });

  it("cancels renewal without extending or removing the paid access period", async () => {
    await cancelModule("user-1", "companion");

    expect(mocks.set).toHaveBeenCalledWith("companionSubs/user-1", {
      autoRenew: false,
      cancelledAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });
});
