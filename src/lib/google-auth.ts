import { getRedirectResult, signInWithPopup, signInWithRedirect, type User } from "firebase/auth";
import { syncUserProfile } from "./account.functions";
import { getFirebaseAuth, googleProvider } from "./firebase";

export type GoogleAuthFlow = "login" | "signup";
export type GoogleAuthResult = { user: User; profile: unknown | null; flow: GoogleAuthFlow };

const REDIRECT_FLOW_KEY = "bq_google_redirect_flow";
/** Browsers where a popup cannot open; full-page redirect works instead. */
const POPUP_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/operation-not-supported-in-this-environment",
]);

function errorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "";
}

/**
 * Creates or refreshes the account profile (and the one-time welcome credits)
 * for every Google sign-in, on /login as well as /signup. A failed sync never
 * blocks entry: the app's auth provider retries it in the background.
 */
export async function syncGoogleProfile(user: User): Promise<unknown | null> {
  try {
    const idToken = await user.getIdToken(true);
    return await syncUserProfile({ data: { idToken, fullName: user.displayName ?? undefined } });
  } catch (error) {
    console.warn("Profile sync warning:", error);
    return null;
  }
}

/**
 * Popup first; when the browser blocks popups (common on mobile and in in-app
 * browsers) fall back to a full-page redirect. Returns null when the page is
 * navigating away for the redirect; the result is picked up by
 * completeGoogleRedirect() when the user comes back.
 */
export async function signInWithGoogle(flow: GoogleAuthFlow): Promise<GoogleAuthResult | null> {
  const auth = getFirebaseAuth();
  try {
    const credential = await signInWithPopup(auth, googleProvider());
    return { user: credential.user, profile: await syncGoogleProfile(credential.user), flow };
  } catch (error) {
    if (!POPUP_FALLBACK_CODES.has(errorCode(error))) throw error;
    try {
      sessionStorage.setItem(REDIRECT_FLOW_KEY, flow);
    } catch {
      // Storage can be unavailable in private modes; the flow label is optional.
    }
    await signInWithRedirect(auth, googleProvider());
    return null;
  }
}

/** Finishes a redirect started by signInWithGoogle(); null when there is none. */
export async function completeGoogleRedirect(): Promise<GoogleAuthResult | null> {
  let flow: GoogleAuthFlow = "login";
  try {
    const stored = sessionStorage.getItem(REDIRECT_FLOW_KEY);
    if (stored === "signup") flow = "signup";
    sessionStorage.removeItem(REDIRECT_FLOW_KEY);
  } catch {
    // Ignore unavailable storage.
  }
  const result = await getRedirectResult(getFirebaseAuth());
  if (!result) return null;
  return { user: result.user, profile: await syncGoogleProfile(result.user), flow };
}

export function welcomeCreditsReady(profile: unknown): boolean {
  return Number((profile as { credits?: number } | null)?.credits) >= 2;
}
