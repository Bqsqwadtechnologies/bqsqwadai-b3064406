import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(), run: vi.fn(), reserve: vi.fn(), settle: vi.fn(), release: vi.fn(), getRes: vi.fn(),
}));
vi.mock("@/lib/firebase-admin.server", () => ({
  adminGetDoc: async (p: string) => m.docs.get(p) ?? null,
  adminSetDoc: async (p: string, d: Record<string, unknown>) => { m.docs.set(p, { ...(m.docs.get(p) ?? {}), ...d }); },
  adminDeleteDoc: async (p: string) => { m.docs.delete(p); },
  adminListDocs: async () => [],
  adminQuery: async (q: { from: Array<{ collectionId: string }>; where: { fieldFilter: { value: { stringValue: string } } } }) => {
    const col = q.from[0].collectionId, uid = q.where.fieldFilter.value.stringValue;
    return [...m.docs.entries()].filter(([p, d]) => p.startsWith(col + "/") && d.uid === uid).map(([p, d]) => ({ ...d, id: p.split("/")[1] }));
  },
}));
vi.mock("@/lib/admin-plan-switch.server", () => ({ adminBypass: async () => false }));
vi.mock("@/lib/credits.server", () => ({
  INSUFFICIENT_CREDITS_MESSAGE: "no credits",
  estimateChatCost: async () => ({ credits: 1, maxRequestTokens: 2000 }),
  reserveChatCredits: m.reserve, settleChatReservation: m.settle, releaseChatReservation: m.release, getChatReservation: m.getRes,
}));
vi.mock("@/lib/assistant.server", () => ({ runAssistant: m.run }));
vi.mock("@/lib/monthly-quota.server", () => ({ recordCompanionTurnUsage: async () => undefined }));
import { companionChat, companionHistory, clearCompanionHistory, saveCompanionProfile, companionProfile } from "./companion.server";
const upstream = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.clearAllMocks();
  m.docs.clear();
  vi.stubGlobal("fetch", upstream);
  m.reserve.mockResolvedValue({ reservationId: "r1" });
  m.getRes.mockResolvedValue({ finalCost: 0.03 });
  m.run.mockResolvedValue({ text: "I'm here for you.", model: "gpt-6-luna", provider: "openai", inputTokens: 50, outputTokens: 20 });
});
describe("Companion on the website backend", () => {
  it("charges measured usage and saves the turn, without the Worker", async () => {
    const r = await companionChat("u1", { message: "I feel lonely" });
    expect(r).toMatchObject({ ok: true, text: "I'm here for you.", creditsCharged: 0.03, cached: false });
    expect(m.settle).toHaveBeenCalledWith("r1", 0, expect.objectContaining({ inputTokens: 50, outputTokens: 20, consumerFeature: "companion" }));
    expect((await companionHistory("u1")).items).toHaveLength(2);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("reuses a saved answer for a repeated question for free", async () => {
    await companionChat("u1", { message: "Hello?" });
    const again = await companionChat("u1", { message: "hello" });
    expect(again).toMatchObject({ cached: true, creditsCharged: 0 });
    expect(m.run).toHaveBeenCalledTimes(1);
  });
  it("releases the hold when the AI fails", async () => {
    m.run.mockRejectedValue(new Error("down"));
    await expect(companionChat("u1", { message: "hi" })).rejects.toThrow();
    expect(m.release).toHaveBeenCalledWith("r1");
    expect(m.settle).not.toHaveBeenCalled();
  });
  it("refuses with 402 when there are no credits", async () => {
    m.reserve.mockRejectedValue(new Error("no credits"));
    await expect(companionChat("u1", { message: "hi" })).rejects.toMatchObject({ status: 402 });
    expect(m.run).not.toHaveBeenCalled();
  });
  it("does not save history when the user turned it off", async () => {
    m.docs.set("companionSettings/u1", { saveHistory: false });
    await companionChat("u1", { message: "private" });
    expect((await companionHistory("u1")).items).toHaveLength(0);
  });
  it("saves and reads the profile, and clears history", async () => {
    await saveCompanionProfile("u1", { personality: "Calm" });
    expect((await companionProfile("u1")).profile.personality).toBe("Calm");
    await companionChat("u1", { message: "x" });
    expect((await clearCompanionHistory("u1")).clearedCount).toBe(2);
  });
});
