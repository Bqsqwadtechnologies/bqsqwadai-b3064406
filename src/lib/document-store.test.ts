import { describe, expect, it } from "vitest";
import { canServeReadFromCloud } from "./document-store.server";

const ready = { mode: "mirror", copy: { status: "complete" } };

describe("Cloud read fallback when Firestore quota is exhausted", () => {
  it("serves reads from the Cloud copy once the copy is complete", () => {
    expect(canServeReadFromCloud("GET", "/accountStatus/u1", 429, ready)).toBe(true);
    expect(canServeReadFromCloud("POST", ":runQuery", 503, ready)).toBe(true);
  });
  it("never redirects writes, so balances cannot split between stores", () => {
    expect(canServeReadFromCloud("PATCH", "/credits/u1", 429, ready)).toBe(false);
    expect(canServeReadFromCloud("POST", ":commit", 429, ready)).toBe(false);
    expect(canServeReadFromCloud("DELETE", "/chats/c1", 429, ready)).toBe(false);
  });
  it("does not use an unfinished copy or mask ordinary errors", () => {
    expect(canServeReadFromCloud("GET", "/users/u1", 429, { mode: "mirror", copy: { status: "running" } })).toBe(false);
    expect(canServeReadFromCloud("GET", "/users/u1", 429, { mode: "firestore", copy: { status: "complete" } })).toBe(false);
    expect(canServeReadFromCloud("GET", "/users/u1", 404, ready)).toBe(false);
    expect(canServeReadFromCloud("GET", "/users/u1", 403, ready)).toBe(false);
  });
});
