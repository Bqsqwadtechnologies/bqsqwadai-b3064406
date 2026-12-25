import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ docs: new Map<string, unknown>(), spend: vi.fn(), refund: vi.fn(), price: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminGetDoc: async (p: string) => m.docs.get(p) ?? null }));
vi.mock("@/lib/credits.server", () => ({ spendCredits: m.spend, refundCredits: m.refund, ADMIN_CREDITS: 999_999_999 }));
vi.mock("@/lib/token-pricing.server", () => {
  class PricingUnavailableError extends Error {}
  return { chargeForGeneration: m.price, PricingUnavailableError };
});
import { runConnectorAction } from "./connector-call.server";
const upstream = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.clearAllMocks();
  m.docs.clear();
  vi.stubGlobal("fetch", upstream);
  process.env.COMPOSIO_API_KEY = "ak_test";
  m.price.mockResolvedValue({ credits: 0.2, ruleVersion: "r:v1" });
  m.spend.mockResolvedValue({ total: 5 });
  m.docs.set("composioSessions/u1__github", { uid: "u1", toolkit: "github", sessionId: "s1" });
  upstream.mockResolvedValue(Response.json({ data: { ok: 1 } }));
});
describe("connector actions on the website", () => {
  it("runs a read action, charges it and calls the provider directly", async () => {
    const r = await runConnectorAction({ uid: "u1", toolkit: "github", toolSlug: "GITHUB_LIST_REPOS", args: {} });
    expect(r).toMatchObject({ ok: true, data: { ok: 1 }, creditsCharged: 0.2, billingStatus: "charged" });
    expect(String(upstream.mock.calls[0][0])).toContain("backend.composio.dev/api/v3.1/tool_router/session/s1/execute");
    expect(String(upstream.mock.calls[0][0])).not.toContain("workers.dev");
  });
  it("blocks write actions without full access and charges nothing", async () => {
    const r = await runConnectorAction({ uid: "u1", toolkit: "github", toolSlug: "GITHUB_CREATE_ISSUE", args: {} });
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(m.spend).not.toHaveBeenCalled();
  });
  it("allows write actions with full access", async () => {
    m.docs.set("composioPermissions/u1__github", { uid: "u1", toolkit: "github", accessMode: "full_access" });
    expect((await runConnectorAction({ uid: "u1", toolkit: "github", toolSlug: "GITHUB_CREATE_ISSUE", args: {} })).ok).toBe(true);
  });
  it("refunds when the provider call fails", async () => {
    upstream.mockResolvedValue(Response.json({ error: "x" }, { status: 500 }));
    const r = await runConnectorAction({ uid: "u1", toolkit: "github", toolSlug: "GITHUB_LIST_REPOS", args: {} });
    expect(r).toMatchObject({ ok: false, status: 502 });
    expect(m.refund).toHaveBeenCalledWith(expect.objectContaining({ uid: "u1", credits: 0.2 }));
  });
  it("returns 402 when credits run out, without calling the provider", async () => {
    m.spend.mockRejectedValue(new Error("Not enough credits."));
    expect((await runConnectorAction({ uid: "u1", toolkit: "github", toolSlug: "GITHUB_LIST_REPOS", args: {} }))).toMatchObject({ ok: false, status: 402 });
    expect(upstream).not.toHaveBeenCalled();
  });
  it("needs a connected session", async () => {
    expect((await runConnectorAction({ uid: "u2", toolkit: "github", toolSlug: "GITHUB_LIST_REPOS", args: {} }))).toMatchObject({ ok: false, status: 404 });
  });
});
