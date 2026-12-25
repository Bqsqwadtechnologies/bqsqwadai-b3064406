import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth, browserLocalPersistence, setPersistence } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { PASSWORD_REQUIREMENTS_MESSAGE } from "./password-policy";

// Publishable Firebase web config — safe to ship to the browser.
export const firebaseConfig = {
  apiKey: "AIzaSyDaVf8JR6fbgdtfg9cw6svPm1nfOzACEu8",
  authDomain: "bqsqwadai.firebaseapp.com",
  projectId: "bqsqwadai",
  storageBucket: "bqsqwadai.firebasestorage.app",
  messagingSenderId: "848359744340",
  appId: "1:848359744340:web:a12167039c5c4cd9839ec1",
  measurementId: "G-ZWW9JBBQV8",
};

export function getFirebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

export function getFirebaseAuth(): Auth {
  const auth = getAuth(getFirebaseApp());
  // Ensure session persistence is set to LOCAL (persists across browser restarts)
  if (typeof window !== "undefined") {
    void setPersistence(auth, browserLocalPersistence);
  }
  return auth;
}

export function getDb(): Firestore {
  return getFirestore(getFirebaseApp());
}

export function getBucket(): FirebaseStorage {
  return getStorage(getFirebaseApp());
}

export function googleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

/** Human-readable messages for Firebase Auth error codes. */
export function firebaseAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  const rawMsg = error instanceof Error ? error.message : "";
  if (
    code === "auth/password-does-not-meet-requirements" ||
    code === "auth/weak-password" ||
    rawMsg.includes("PASSWORD_DOES_NOT_MEET_REQUIREMENTS")
  ) {
    return PASSWORD_REQUIREMENTS_MESSAGE;
  }
  switch (code) {
    case "auth/invalid-email":
      return "That email address doesn't look valid.";
    case "auth/missing-password":
      return "Please enter your password.";
    case "auth/email-already-in-use":
      return "An account already exists with this email. Try logging in.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/internal-error":
    case "auth/invalid-api-key":
      return "Sign-in isn't available right now. Please try again shortly.";
    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google sign-in popup. Please allow popups and try again.";
    case "auth/cancelled-popup-request":
      return "Google sign-in was cancelled.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact support for help.";
    case "auth/requires-recent-login":
      return "For your security, please log out and log in again, then retry.";
    case "auth/account-exists-with-different-credential":
      return "This email is already registered with a different sign-in method.";
    case "auth/network-request-failed":
      return "Network problem. Check your connection and try again.";
    case "auth/unauthorized-domain":
      return "Google sign-in isn't available on this web address yet. Please use bqsqwadai.com or sign in with email.";
    case "auth/operation-not-allowed":
      return "This sign-in method isn't available right now. Please try another way to sign in.";
    default:
      return readableErrorText(rawMsg, code);
  }
}

const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";
const INFRASTRUCTURE_TEXT = /firebase|firestore|googleapis|identitytoolkit|cloudflare|workers\.dev|supabase|\bauth\/[a-z0-9-]+/i;

/**
 * Keeps app-authored error text (profile saves, uploads, "Please sign in
 * again.") readable while still hiding raw sign-in service errors.
 */
function readableErrorText(rawMsg: string, code: string): string {
  if (code.startsWith("auth/")) return GENERIC_ERROR_MESSAGE;
  const cleaned = rawMsg.replace(/^Firebase:\s*(Error\s*)?/i, "").trim();
  if (!cleaned) return GENERIC_ERROR_MESSAGE;
  if (/^\(?auth\/[a-z0-9-]+\)?\.?$/i.test(cleaned)) return GENERIC_ERROR_MESSAGE;
  if (INFRASTRUCTURE_TEXT.test(rawMsg)) return GENERIC_ERROR_MESSAGE;
  if (cleaned.length > 240) return GENERIC_ERROR_MESSAGE;
  return cleaned;
}
