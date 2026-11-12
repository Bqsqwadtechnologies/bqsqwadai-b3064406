import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * BQ Sqwad AI chat billing must never be a flat per-message fee.
 *
 * Every chat is reserved from an estimate and settled from the provider's real
 * input / cached-input / output token counts, priced by the admin-configured
 * token rules. These tests lock that rule in: a chat that reports usage is
 * charged exactly that measured price, and a chat with no usage data is charged
 * nothing — it is never rounded up to one credit.
 */

const store = vi.hoisted(() => ({ docs: {} as Record<string, Record<string, unknown> | null> }));
const pricing = vi.hoisted(() => ({
  credits: 0.03,
  providerCostUsd: 0.004,
  ruleVersion: "rule-openai-chat:v1",
  calls: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/firebase-admin.server", () => ({
  ADMIN_EMAILS: [],
  adminDeleteDoc: vi.fn(),
  adminGetDoc: async (path: string) => store.docs[path] ?? null,
  adminQuery: async () => [],
  adminSetDoc: vi.fn(),
  adminUpdateAtomic: async (path: string, mutate: (current: Record<string, unknown> | null) => { patch?: Record<string, unknown>; result: unknown }) => {
    const outcome = mutate(store.docs[path] ?? null);
    if (outcome?.patch) store.docs[path] = { ...(store.docs[path] ?? {}), ...outcome.patch };
    return outcome?.result;
  },
  adminAtomicDocuments: async (paths: string[], callback: (docs: Record<string, Record<string, unknown> | null>) => { patches: Record<string, Record<string, unknown>>; result: unknown }) => {
    const view: Record<string, Record<string, unknown> | null> = {};
    for (const path of paths) view[path] = store.docs[path] ?? null;
    const outcome = callback(view);
    for (const [path, patch] of Object.entries(outcome.patches ?? {})) {
      store.docs[path] = { ...(store.docs[path] ?? {}), ...patch };
    }
    return outcome.result;
  },
}));

vi.mock("@/lib/usage-billing.server", () => ({
  priceProviderTokens: async (input: Record<string, unknown>) => {
    pricing.calls.push(input);
    return { credits: pricing.credits, providerCostUsd: pricing.providerCostUsd, ruleVersion: pricing.ruleVersion };
  },
  planIncludesUsage: async () => false,
}));

vi.mock("@/lib/admin-plan-switch.server", () => ({ adminBypass: async () => false }));
vi.mock("@/lib/guard.server", () => ({ callerIp: async () => null }));
vi.mock("@/lib/audit.server", () => ({ logAudit: async () => undefined }));

import { ensureSignupBonus, getBalance, reserveChatCredits, settleChatReservation } from "./credits.server";

const USER = "users/user-a";
const RESERVATION = "chatReservations/res-1";

function seed(input: { permanent: number; estimatedCost: number }) {
  store.docs = {
    [USER]: {
      uid: "user-a",
      email: "subscriber@example.com",
      subscriptionPlan: "free",
      credits: input.permanent,
      subCredits: 0,
      dailyFreeCredits: 0,
      dailyFreeCreditsDate: "2000-01-01",
    },
    [RESERVATION]: {
      uid: "user-a",
      requestId: "req-1",
      estimatedCost: input.estimatedCost,
      finalCost: null,
      status: "reserved",
      freeEligible: false,
      freeConsumed: 0,
      paidEligible: true,
      admin: false,
      planIncluded: false,
      modelId: "gpt-6-luna",
      balanceBefore: input.permanent + input.estimatedCost,
      buckets: { daily: 0, subscription: 0, permanent: input.estimatedCost },
      dailyDate: "2000-01-01",
      subExpiresAt: null,
      createdAt: new Date().toISOString(),
    },
  };
  pricing.calls = [];
  pricing.credits = 0.03;
}

function ledgerRows(feature: string) {
  return Object.entries(store.docs)
    .filter(([path]) => path.startsWith("creditTransactions/"))
    .map(([, doc]) => doc as Record<string, unknown>)
    .filter((doc) => String(doc.feature ?? "") === feature);
}

beforeEach(() => {
  store.docs = {};
  pricing.calls = [];
});

describe("chat settlement uses measured token usage, never a flat fee", () => {
  it("charges the admin token price for the reported usage, not one credit", async () => {
    seed({ permanent: 0.95, estimatedCost: 0.05 });

    await settleChatReservation("res-1", 0, {
      inputTokens: 1200,
      outputTokens: 300,
      cachedInputTokens: 100,
      model: "gpt-6-luna",
      provider: "openai",
    });

    // Pricing was asked for the real usage, split by category.
    expect(pricing.calls).toHaveLength(1);
    expect(pricing.calls[0]).toMatchObject({
      feature: "chat",
      model: "gpt-6-luna",
      inputTokens: 1200,
      outputTokens: 300,
      cachedInputTokens: 100,
    });

    const reservation = store.docs[RESERVATION] as Record<string, unknown>;
    expect(reservation.status).toBe("settled");
    expect(reservation.finalCost).toBe(0.03);
    expect(reservation.finalCost).not.toBe(1);

    const usage = Object.entries(store.docs)
      .find(([path]) => path.startsWith("providerUsage/"))?.[1] as Record<string, unknown>;
    expect(usage.creditsCharged).toBe(0.03);
    expect(usage.inputTokens).toBe(1200);
    expect(usage.outputTokens).toBe(300);

    // The 0.02 over-reserve goes back to the same bucket it came from.
    const user = store.docs[USER] as Record<string, unknown>;
    expect(user.credits).toBe(0.97);

    const chatRows = ledgerRows("chat");
    expect(chatRows).toHaveLength(1);
    expect(chatRows[0].credits).toBe(0.02);
    expect(chatRows[0].type).toBe("refund");
    expect(chatRows[0].balanceAfter).toBe(0.97);
  });

  it("charges nothing when the provider reported no usage, instead of inventing one credit", async () => {
    seed({ permanent: 0.95, estimatedCost: 0.05 });

    await settleChatReservation("res-1", 0, { inputTokens: 0, outputTokens: 0, model: "gpt-6-luna" });

    expect(pricing.calls).toHaveLength(0);
    const reservation = store.docs[RESERVATION] as Record<string, unknown>;
    expect(reservation.status).toBe("settled");
    expect(reservation.finalCost).toBe(0);
    expect((store.docs[USER] as Record<string, unknown>).credits).toBe(1);

    const chatRows = ledgerRows("chat");
    expect(chatRows).toHaveLength(1);
    expect(chatRows[0].credits).toBe(0.05);
    expect(chatRows.some((row) => Math.abs(Number(row.credits)) === 1)).toBe(false);
  });

  it("refunds the whole reserve when the request failed", async () => {
    seed({ permanent: 0.95, estimatedCost: 0.05 });

    await settleChatReservation("res-1", 0, { status: "failed", inputTokens: 1200, outputTokens: 300 });

    expect(pricing.calls).toHaveLength(0);
    const reservation = store.docs[RESERVATION] as Record<string, unknown>;
    expect(reservation.status).toBe("released");
    expect(reservation.finalCost).toBe(0);
    expect((store.docs[USER] as Record<string, unknown>).credits).toBe(1);
  });

  it("prices a larger reply higher than a short one from the same rules", async () => {
    seed({ permanent: 0.85, estimatedCost: 0.15 });
    pricing.credits = 0.12;
    await settleChatReservation("res-1", 0, { inputTokens: 5000, outputTokens: 2000, model: "gpt-6-luna" });
    const big = (store.docs[RESERVATION] as Record<string, unknown>).finalCost;

    seed({ permanent: 0.99, estimatedCost: 0.02 });
    pricing.credits = 0.004;
    await settleChatReservation("res-1", 0, { inputTokens: 40, outputTokens: 12, model: "gpt-6-luna" });
    const small = (store.docs[RESERVATION] as Record<string, unknown>).finalCost;

    expect(big).toBe(0.12);
    expect(small).toBe(0.004);
    expect(Number(big)).toBeGreaterThan(Number(small));
  });
});

describe("chat reservation charges the estimate, never one credit", () => {
  it("reserves exactly the estimated cost", async () => {
    store.docs = {
      [USER]: {
        uid: "user-a",
        email: "subscriber@example.com",
        subscriptionPlan: "free",
        credits: 1,
        subCredits: 0,
        dailyFreeCredits: 0,
        dailyFreeCreditsDate: "2000-01-01",
      },
    };

    const result = await reserveChatCredits({
      uid: "user-a",
      estimatedCost: 0.04,
      requestId: "req-2",
      modelId: "gpt-6-luna",
    });

    expect(result.cost).toBe(0.04);
    expect(result.cost).not.toBe(1);
    const user = store.docs[USER] as Record<string, unknown>;
    expect(user.credits).toBe(0.96);

    const reserveRows = ledgerRows("chat-reserve");
    expect(reserveRows).toHaveLength(1);
    expect(reserveRows[0].credits).toBe(-0.04);
    expect(reserveRows.some((row) => Number(row.credits) === -1)).toBe(false);
  });
});


describe("one-time welcome credit migration", () => {
  it("grants exactly two credits once to a newly-created account", async () => {
    const createdAt = "2026-11-12T00:00:00.000Z";
    store.docs["users/new-user"] = {
      uid: "new-user", email: "new@example.com", subscriptionPlan: "free",
      credits: 0, subCredits: 0, dailyFreeCredits: 0, dailyFreeCreditsDate: "",
    };
    const first = await ensureSignupBonus({ uid: "new-user", email: "new@example.com", createdAt });
    expect(first.permanent).toBe(2);
    expect(first.daily).toBe(0);
    expect(store.docs["welcomeCreditGrants/new-user"]).toMatchObject({ uid: "new-user", credits: 2, policyVersion: 1 });
    expect(store.docs["creditTransactions/welcome_new-user"]).toMatchObject({
      uid: "new-user", type: "grant", feature: "welcome_credit", credits: 2,
    });

    const second = await ensureSignupBonus({ uid: "new-user", email: "new@example.com", createdAt });
    expect(second.permanent).toBe(2);
    expect(store.docs["creditTransactions/welcome_new-user"]).toMatchObject({ credits: 2 });
  });

  it("does not grant welcome credits to accounts created before rollout", async () => {
    store.docs["users/old-user"] = {
      uid: "old-user", email: "old@example.com", subscriptionPlan: "free",
      credits: 0, subCredits: 0, dailyFreeCredits: 1, dailyFreeCreditsDate: "2026-11-12",
    };
    const balance = await ensureSignupBonus({
      uid: "old-user", email: "old@example.com", createdAt: "2026-11-11T23:59:59.000Z",
    });
    expect(balance.permanent).toBe(0);
    expect(balance.daily).toBe(0);
    expect(store.docs["users/old-user"]?.dailyFreeCredits).toBe(0);
    expect(store.docs["welcomeCreditGrants/old-user"]).toBeUndefined();
  });

  it("never exposes a legacy daily balance as spendable", async () => {
    store.docs["users/legacy-user"] = {
      uid: "legacy-user", email: "legacy@example.com", subscriptionPlan: "free",
      credits: 0.25, subCredits: 0, dailyFreeCredits: 9, dailyFreeCreditsDate: "2026-11-12",
    };
    const balance = await getBalance("legacy-user");
    expect(balance.total).toBe(0.25);
    expect(balance.daily).toBe(0);
    expect(store.docs["users/legacy-user"]?.dailyFreeCredits).toBe(0);
  });
});
