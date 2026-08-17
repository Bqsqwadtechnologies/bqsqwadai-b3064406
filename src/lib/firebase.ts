import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth, browserLocalPersistence, setPersistence } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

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
  switch (code) {
    case "auth/invalid-email":
      return "That email address doesn't look valid.";
    case "auth/missing-password":
      return "Please enter your password.";
    case "auth/weak-password":
      return "Password is too weak — use at least 6 characters.";
    case "auth/email-already-in-use":
      return "An account already exists with this email. Try logging in.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google sign-in popup.";
    case "auth/account-exists-with-different-credential":
      return "This email is already registered with a different sign-in method.";
    case "auth/network-request-failed":
      return "Network problem. Check your connection and try again.";
    case "auth/unauthorized-domain":
      return "This domain isn't authorised in Firebase Authentication settings yet.";
    case "auth/operation-not-allowed":
      return "This sign-in method isn't enabled in your Firebase project yet.";
    default:
      return error instanceof Error ? error.message : "Something went wrong. Please try again.";
  }
}
