import { describe, expect, it } from "vitest";
import { friendlyCodronMessage, statusForCodronMessage } from "./codron-errors";

describe("BQ-Codron friendly errors", () => {
  it("keeps short messages written for people", () => {
    expect(friendlyCodronMessage(new Error("You need at least 4.5 credits to start a workspace."))).toBe(
      "You need at least 4.5 credits to start a workspace.",
    );
    expect(friendlyCodronMessage(new Error("That web address is already taken. Try another one."))).toBe(
      "That web address is already taken. Try another one.",
    );
  });
  it("hides internal and technical details", () => {
    expect(friendlyCodronMessage(new Error('Firestore write failed (500): {"error":"x"}'))).toBe(
      "Something went wrong. Please try again.",
    );
    expect(friendlyCodronMessage(new Error("TypeError: Cannot read properties of undefined\n    at foo (x.ts:1)"))).toBe(
      "Something went wrong. Please try again.",
    );
    expect(friendlyCodronMessage(new Error("fetch failed"))).toBe("Something went wrong. Please try again.");
  });
  it("maps sessions, limits and timeouts", () => {
    expect(friendlyCodronMessage(new Error("Invalid ID token"))).toBe("Your session has ended. Please sign in again.");
    expect(friendlyCodronMessage(new Error("429 Too Many Requests"))).toMatch(/busy/);
    expect(statusForCodronMessage("Your session has ended. Please sign in again.")).toBe(401);
    expect(statusForCodronMessage("You need at least 4.5 credits to start a workspace.")).toBe(402);
  });
});
