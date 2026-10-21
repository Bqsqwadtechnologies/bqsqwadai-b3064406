import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("jose", () => ({
  createRemoteJWKSet: vi.fn(), jwtVerify: vi.fn(),
  importPKCS8: vi.fn(async () => ({})),
  SignJWT: class {
    setProtectedHeader() { return this; }
    setIssuer() { return this; }
    setSubject() { return this; }
    setAudience() { return this; }
    setIssuedAt() { return this; }
    setExpirationTime() { return this; }
    async sign() { return "test-assertion"; }
  },
}));

type Write = { update?: { name: string; fields: Record<string, unknown> }; currentDocument?: { exists?: boolean; updateTime?: string }; updateMask?: { fieldPaths: string[] }; create?: unknown };
let commits: Write[][];
let conflict: boolean;
let fail: boolean;
let adminAtomicDocuments: typeof import("./firebase-admin.server").adminAtomicDocuments;

beforeEach(async () => {
  vi.resetModules();
  commits = []; conflict = false; fail = false;
  vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", JSON.stringify({ client_email: "test@example.invalid", private_key: "test-only" }));
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    if (input === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "test-only", expires_in: 3600 });
    if (input.endsWith(":commit")) {
      const { writes } = JSON.parse(String(init?.body)) as { writes: Write[] };
      commits.push(writes);
      // Model the REST schema that production rejected, not an in-memory ledger.
      if (writes.some(w => w.create || !w.update?.name.startsWith("projects/") || w.update.name.includes("https:"))) {
        return Response.json({ error: { status: "INVALID_ARGUMENT" } }, { status: 400 });
      }
      if (fail) return Response.json({ error: { status: "INVALID_ARGUMENT" } }, { status: 400 });
      if (conflict && commits.length === 1) return Response.json({ error: { status: "ALREADY_EXISTS" } }, { status: 409 });
      return Response.json({ writeResults: [] });
    }
    if (input.endsWith("/users/user-a")) return Response.json({ fields: { credits: { integerValue: "10" }, untouched: { booleanValue: true } }, updateTime: "2026-10-21T06:00:00Z" });
    if (conflict && commits.length > 0 && input.endsWith("/reservations/turn-a")) return Response.json({ fields: { amount: { integerValue: "1" } }, updateTime: "2026-10-21T06:01:00Z" });
    return new Response(null, { status: 404 });
  }));
  ({ adminAtomicDocuments } = await import("./firebase-admin.server"));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Firestore chat reservation commit contract", () => {
  it("atomically updates the wallet and exclusively creates one reservation and ledger row", async () => {
    const result = await adminAtomicDocuments(["users/user-a", "reservations/turn-a", "transactions/turn-a"], () => ({
      patches: { "users/user-a": { credits: 9 }, "reservations/turn-a": { amount: 1 }, "transactions/turn-a": { credits: -1 } }, result: "reserved",
    }));
    expect(result).toBe("reserved");
    expect(commits).toHaveLength(1);
    expect(commits[0]).toEqual([
      { update: { name: "projects/bqsqwadai/databases/(default)/documents/users/user-a", fields: { credits: { integerValue: "9" } } }, updateMask: { fieldPaths: ["credits"] }, currentDocument: { updateTime: "2026-10-21T06:00:00Z" } },
      { update: { name: "projects/bqsqwadai/databases/(default)/documents/reservations/turn-a", fields: { amount: { integerValue: "1" } } }, currentDocument: { exists: false } },
      { update: { name: "projects/bqsqwadai/databases/(default)/documents/transactions/turn-a", fields: { credits: { integerValue: "-1" } } }, currentDocument: { exists: false } },
    ]);
  });
  it("re-reads after a concurrent create and returns replay without a second grant", async () => {
    conflict = true;
    const result = await adminAtomicDocuments(["reservations/turn-a"], (docs): { patches: Record<string, Record<string, unknown>>; result: string } => docs["reservations/turn-a"]
      ? { patches: {}, result: "replay" }
      : { patches: { "reservations/turn-a": { amount: 1 } }, result: "reserved" });
    expect(result).toBe("replay");
    expect(commits).toHaveLength(1);
  });
  it("never commits a patch for a document that was not read", async () => {
    await expect(adminAtomicDocuments(["users/user-a"], () => ({ patches: { "users/user-b": { credits: 99 } }, result: null }))).rejects.toThrow("Atomic write path was not read");
    expect(commits).toHaveLength(0);
  });
  it("fails rather than reporting a reservation when the server rejects the commit", async () => {
    fail = true;
    await expect(adminAtomicDocuments(["reservations/turn-a"], () => ({ patches: { "reservations/turn-a": { amount: 1 } }, result: "reserved" }))).rejects.toThrow("Firestore atomic commit failed (400)");
    expect(commits).toHaveLength(1);
  });
});