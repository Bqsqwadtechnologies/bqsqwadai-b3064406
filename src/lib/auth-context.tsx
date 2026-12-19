import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
  useRef,
} from "react";
import { reportSignIn } from "@/lib/alerts.functions";
import { onAuthStateChanged, signOut as fbSignOut, type User } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import { getMyProfile, markOffline, syncUserProfile } from "@/lib/account.functions";
import { applyVoicePreference } from "@/lib/voice-preference";
import { claimReferral } from "@/lib/referral-program.functions";
import { clearPendingReferral, readPendingReferral } from "@/lib/referral-invite";
import { trackEvent } from "@/lib/analytics";
import { useThemeStore, DEFAULT_THEME } from "@/lib/theme-store";

export type UserProfile = {
  uid: string;
  userId?: string;
  fullName?: string;
  username?: string;
  email?: string;
  emailVerified?: boolean;
  profilePhoto?: string;
  createdAt?: string;
  lastLogin?: string;
  country?: string;
  subscriptionPlan?: string;
  onlineStatus?: boolean;
  role?: string;
  credits?: number;
  memoryEnabled?: boolean;
  improveAiEnabled?: boolean;
  /** Selected AI voice id (see src/lib/voices.ts). */
  voiceId?: string;
  isAdmin?: boolean;
  theme?: any;
};


type AuthState = {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthState | null>(null);

/** Never let a slow backend call hold the whole app on a loader. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("Profile sync timed out.")), ms),
    ),
  ]);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, async (next) => {
      // Ensure the browser persists the session across restarts.
      if (next && typeof window !== "undefined") {
        const { setPersistence, browserLocalPersistence } = await import("firebase/auth");
        void setPersistence(auth, browserLocalPersistence).catch(() => {});
      }
      
      setUser(next);
      if (!next) {
        setProfile(null);
        setLoading(false);
        return;
      }

      // Restore session: Progressively load profile data in background.
      // Set loading false IMMEDIATELY to prevent blocking app startup.
      setLoading(false);
      
      // Perform sync in background without blocking the UI
      void (async () => {
        try {
          const idToken = await next.getIdToken();
          // New-device sign-in alert (once per browser session).
          try {
            const k = `bq_signin_reported_${next.uid}`;
            if (!sessionStorage.getItem(k)) {
              sessionStorage.setItem(k, "1");
              void reportSignIn({ data: { idToken, ua: navigator.userAgent.slice(0, 400) } }).catch(() => undefined);
            }
          } catch { /* storage unavailable */ }
          const synced = (await withTimeout(
            syncUserProfile({
              data: {
                idToken,
                fullName: next.displayName ?? undefined,
                photoURL: next.photoURL ?? undefined,
              },
            }),
            10000,
          )) as UserProfile;
          
          // Strict Account Isolation: Ensure the profile matches the authenticated UID.
          if (synced && synced.uid === next.uid) {
            setProfile(synced);
          } else {
            console.error("Profile UID mismatch. Isolation breach prevented.");
            setProfile(null);
          }

          const pending = readPendingReferral();
          if (pending) {
            try {
              const result = await claimReferral({ data: { idToken, code: pending } });
              if (result.linked || result.reason !== "unknown-code") clearPendingReferral();
            } catch (error) {
              console.error("Referral attribution failed", error);
            }
          }
        } catch (error) {
          console.error("Failed to sync profile", error);
          // Session Restoration Fallback: If the backend sync times out or fails, 
          // we use the authenticated user object to avoid locking the user out.
          setProfile({
            uid: next.uid,
            fullName: next.displayName ?? undefined,
            email: next.email ?? undefined,
            emailVerified: next.emailVerified,
            profilePhoto: next.photoURL ?? undefined,
            createdAt: next.metadata.creationTime
              ? new Date(next.metadata.creationTime).toISOString()
              : new Date().toISOString(),
            subscriptionPlan: "free",
            credits: 0,
          });
        }
      })();
    });
    return unsub;
  }, []);

  // Refresh the canonical server-owned profile periodically so a wallpaper
  // uploaded from Android appears in an already-open website session. Browser
  // Firestore reads remain disabled; this uses the authenticated server function.
  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    const refreshRemoteProfile = async () => {
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current || current.uid !== user.uid) return;
        const idToken = await current.getIdToken();
        const fresh = (await getMyProfile({ data: { idToken } })) as UserProfile | null;
        if (active && fresh?.uid === user.uid) setProfile(fresh);
      } catch {
        // Keep the last successfully loaded account profile during outages.
      }
    };
    // Every 5 minutes, and only while the tab is visible (saves Firebase quota).
    let last = Date.now();
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      last = Date.now();
      void refreshRemoteProfile();
    };
    const timer = window.setInterval(tick, 5 * 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= 60_000) tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?.uid]);

  // Apply the account's canonical appearance after profile sync. This is what
  // makes an Android-uploaded wallpaper appear on the website, and vice versa.
  const setTheme = useThemeStore((state) => state.setTheme);
  const resetTheme = useThemeStore((state) => state.resetTheme);
  // Apply the account theme only when its saved content actually changes, so the
  // periodic profile refresh never overwrites unsaved local appearance edits.
  const themeKey = profile?.theme && typeof profile.theme === "object" ? JSON.stringify(profile.theme) : "";
  const appliedThemeRef = useRef("");
  useEffect(() => {
    if (!themeKey || appliedThemeRef.current === `${profile?.uid}:${themeKey}`) return;
    appliedThemeRef.current = `${profile?.uid}:${themeKey}`;
    setTheme(JSON.parse(themeKey));
  }, [profile?.uid, themeKey, setTheme]);

  // Keep the active AI voice in sync with the account (or the device default).
  useEffect(() => {
    applyVoicePreference(profile?.voiceId ?? null);
  }, [profile?.voiceId]);

  const refreshProfile = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    const idToken = await current.getIdToken(true);
    const fresh = (await getMyProfile({ data: { idToken } })) as UserProfile | null;
    setProfile(fresh);
  }, []);

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    trackEvent("logout");
    const current = auth.currentUser;
    if (current) {
      try {
        const idToken = await current.getIdToken();
        await markOffline({ data: { idToken } });
      } catch {
        /* non-fatal */
      }
    }
    await fbSignOut(auth);
    setProfile(null);
    resetTheme();
    // Security: Clear all local storage and session data to prevent cross-account leakage
    try {
      localStorage.clear();
      sessionStorage.clear();
      // Force a full page reload to reset all in-memory React state and caches
      window.location.href = "/";
    } catch (e) {
      console.error("Storage clear failed", e);
      window.location.href = "/";
    }
  }, [resetTheme]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      profile,
      loading,
      isAdmin: profile?.role === "super_admin" || profile?.role === "platform_admin" || profile?.role === "finance_admin" || profile?.role === "support_admin" || profile?.role === "content_admin" || profile?.isAdmin === true || user?.email?.trim().toLowerCase() === "isaacoshiomole0@gmail.com",
      refreshProfile,
      signOut,
    }),
    [user, profile, loading, refreshProfile, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
