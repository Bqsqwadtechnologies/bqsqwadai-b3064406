import { describe, expect, it } from "vitest";
import { firebaseAuthErrorMessage } from "./firebase";

describe("firebaseAuthErrorMessage keeps app error text", () => {
  it("returns app-authored messages unchanged", () => {
    expect(firebaseAuthErrorMessage(new Error("Upload failed (413)"))).toBe("Upload failed (413)");
    expect(firebaseAuthErrorMessage(new Error("Please sign in again."))).toBe("Please sign in again.");
    expect(firebaseAuthErrorMessage(new Error("Display name is too long."))).toBe("Display name is too long.");
  });

  it("hides raw sign-in service errors", () => {
    expect(firebaseAuthErrorMessage(new Error("Firebase: Error (auth/unknown-error)."))).toBe(
      "Something went wrong. Please try again.",
    );
    expect(firebaseAuthErrorMessage({ code: "auth/some-new-code", message: "x" })).toBe(
      "Something went wrong. Please try again.",
    );
    expect(firebaseAuthErrorMessage(new Error("Request to firestore.googleapis.com failed"))).toBe(
      "Something went wrong. Please try again.",
    );
  });

  it("falls back for empty or non-error values", () => {
    expect(firebaseAuthErrorMessage(undefined)).toBe("Something went wrong. Please try again.");
    expect(firebaseAuthErrorMessage(new Error(""))).toBe("Something went wrong. Please try again.");
  });
});
