import { beforeEach, describe, expect, it, vi } from "vitest";
const store = vi.hoisted(() => ({ docs: {} as Record<string, Record<string, unknown> | null> }));
vi.mock("@/lib/firebase-admin.server", () => ({
  ADMIN_EMAILS: [], adminDeleteDoc: vi.fn(), adminGetDoc: vi.fn(), adminQuery: vi.fn(), adminSetDoc: vi.fn(), adminUpdateAtomic: vi.fn(),
  adminAtomicDocuments: async (_paths: string[], callback: (docs: typeof store.docs) => { patches: typeof store.docs; result: unknown }) => {
    const outcome = callback(store.docs);
    Object.assign(store.docs, outcome.patches);
    return outcome.result;
  },
}));
import { claimAiRequest, linkAiRequestReservation } from "./credits.server";

beforeEach(() => { store.docs = {}; });
describe("canonical AI request idempotency", () => {
  it("returns a new claim and reuses the original request ID on retry", async () => {
    const input = { uid: "user-a", feature: "chat", key: "same-key", requestId: "original" };
    expect(await claimAiRequest(input)).toEqual({ requestId: "original", replay: false, reservationId: null });
    expect(await claimAiRequest({ ...input, requestId: "retry" })).toEqual({ requestId: "original", replay: true, reservationId: null });
    expect(Object.keys(store.docs)).toHaveLength(1);
  });
  it("keeps different users' request claims separate", async () => {
    await claimAiRequest({ uid: "user-a", feature: "chat", key: "shared", requestId: "a" });
    expect(await claimAiRequest({ uid: "user-b", feature: "chat", key: "shared", requestId: "b" })).toEqual({ requestId: "b", replay: false, reservationId: null });
    expect(Object.keys(store.docs)).toHaveLength(2);
  });
  it("returns the linked reservation on replay", async () => {
    const input = { uid: "user-a", feature: "chat", key: "key", requestId: "original" };
    await claimAiRequest(input);
    const row = Object.values(store.docs)[0];
    if (!row) throw new Error("Missing claim");
    row.reservationId = "reservation-a";
    expect((await claimAiRequest(input)).reservationId).toBe("reservation-a");
  });
});