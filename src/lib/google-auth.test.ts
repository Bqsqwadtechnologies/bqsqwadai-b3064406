import { beforeEach, describe, expect, it, vi } from "vitest";

const popup = vi.fn();
const redirect = vi.fn();
const redirectResult = vi.fn();
const sync = vi.fn();

vi.mock("firebase/auth", () => ({
  signInWithPopup: (...args: unknown[]) => popup(...args),
  signInWithRedirect: (...args: unknown[]) => redirect(...args),
  getRedirectResult: (...args: unknown[]) => redirectResult(...args),
}));
vi.mock("./firebase", () => ({ getFirebaseAuth: () => ({}), googleProvider: () => ({}) }));
vi.mock("./account.functions", () => ({ syncUserProfile: (...args: unknown[]) => sync(...args) }));

import { completeGoogleRedirect, signInWithGoogle, welcomeCreditsReady } from "./google-auth";

const user = { displayName: "Ada", getIdToken: vi.fn(async () => "token") };

describe("Google sign-in", () => {
  beforeEach(() => {
    popup.mockReset();
    redirect.mockReset();
    redirectResult.mockReset();
    sync.mockReset();
  });

  it("syncs the profile after a login popup, not only on signup", async () => {
    popup.mockResolvedValue({ user });
    sync.mockResolvedValue({ credits: 2 });
    const result = await signInWithGoogle("login");
    expect(sync).toHaveBeenCalledWith({ data: { idToken: "token", fullName: "Ada" } });
    expect(result?.flow).toBe("login");
    expect(welcomeCreditsReady(result?.profile)).toBe(true);
  });

  it("falls back to a redirect when the popup is blocked", async () => {
    popup.mockRejectedValue({ code: "auth/popup-blocked" });
    redirect.mockResolvedValue(undefined);
    expect(await signInWithGoogle("signup")).toBeNull();
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it("does not redirect when the user closes the popup", async () => {
    popup.mockRejectedValue({ code: "auth/popup-closed-by-user" });
    await expect(signInWithGoogle("login")).rejects.toEqual({ code: "auth/popup-closed-by-user" });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("still signs in when the profile sync fails", async () => {
    popup.mockResolvedValue({ user });
    sync.mockRejectedValue(new Error("offline"));
    const result = await signInWithGoogle("login");
    expect(result?.user).toBe(user);
    expect(result?.profile).toBeNull();
  });

  it("completes a pending redirect and syncs the profile", async () => {
    redirectResult.mockResolvedValue({ user });
    sync.mockResolvedValue({ credits: 0 });
    const result = await completeGoogleRedirect();
    expect(result?.user).toBe(user);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("returns null when there is no pending redirect", async () => {
    redirectResult.mockResolvedValue(null);
    expect(await completeGoogleRedirect()).toBeNull();
    expect(sync).not.toHaveBeenCalled();
  });
});
