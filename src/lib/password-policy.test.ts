import { describe, expect, it } from "vitest";
import { passwordRules, validatePassword, PASSWORD_REQUIREMENTS_MESSAGE } from "./password-policy";
import { firebaseAuthErrorMessage } from "./firebase";

describe("password policy", () => {
  it("rejects passwords missing policy requirements", () => {
    expect(validatePassword("Ab1")).toMatch(/8 characters/);
    expect(validatePassword("password123")).toMatch(/uppercase/);
    expect(validatePassword("tester2026")).toMatch(/uppercase/);
    expect(validatePassword("TESTER2026")).toMatch(/lowercase/);
    expect(validatePassword("TesterABCD")).toMatch(/number/);
    expect(validatePassword("Tester2026")).toBeNull();
    expect(passwordRules("Tester2026").every((r) => r.met)).toBe(true);
  });

  it("maps the policy rejection to a clear message", () => {
    expect(firebaseAuthErrorMessage({ code: "auth/password-does-not-meet-requirements" })).toBe(
      PASSWORD_REQUIREMENTS_MESSAGE,
    );
    expect(
      firebaseAuthErrorMessage(
        new Error("Firebase: PASSWORD_DOES_NOT_MEET_REQUIREMENTS : Missing password requirements"),
      ),
    ).toBe(PASSWORD_REQUIREMENTS_MESSAGE);
    expect(firebaseAuthErrorMessage({ code: "auth/weak-password" })).toBe(PASSWORD_REQUIREMENTS_MESSAGE);
    expect(firebaseAuthErrorMessage({ code: "auth/invalid-credential" })).toBe("Incorrect email or password.");
  });
});
