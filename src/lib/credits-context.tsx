import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getFirebaseAuth } from "@/lib/firebase";
import { getDailyChatUsage, getMyBalance } from "@/lib/credits.functions";
import { useAuth } from "@/lib/auth-context";
import { OutOfCreditsDialog } from "@/components/credits/OutOfCreditsDialog";

export type DailyChatUsage = {
  date: string;
  used: number;
  limit: number;
};

type CreditsState = {
  /** Total usable credits (permanent + unexpired subscription credits). */
  total: number | null;
  /** Legacy compatibility DTO; recurring free chat requests are disabled. */
  dailyChat: DailyChatUsage | null;
  loading: boolean;
  refresh: () => Promise<void>;
  /** Opens the upgrade popup (also called automatically when credits hit 0). */
  openUpgrade: (reason?: string) => void;
  /** Returns false and shows the upgrade popup when the balance is too low. */
  ensureCredits: (needed?: number) => boolean;
  /** Returns false and shows the upgrade popup when the credit balance is exhausted. */
  ensureFreeChat: () => boolean;
};

export const CreditsContext = createContext<CreditsState | null>(null);

/**
 * Upgrade prompts are never advertised up front (§1-§3): they appear only when
 * the backend balance proves the user has genuinely run out of access, and a
 * dismissal ("Maybe later") is respected for a cooldown window.
 */
const DISMISS_KEY = "bq_upgrade_prompt_dismissed_at";
const DISMISS_COOLDOWN_MS = 30 * 60 * 1000;

function dismissedRecently(): boolean {
  try {
    const raw = window.sessionStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    return Date.now() - Number(raw) < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function CreditsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [total, setTotal] = useState<number | null>(null);
  const [dailyChat, setDailyChat] = useState<DailyChatUsage | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | undefined>(undefined);
  // Share one in-flight balance request between every caller so a page with
  // several credit-aware widgets never fires the same request twice.
  const inFlight = useRef<Promise<void> | null>(null);
  const refreshQueued = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const refresh = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) {
      setTotal(null);
      setDailyChat(null);
      return;
    }
    if (inFlight.current) {
      // A balance read may have started before a just-finished chat settled.
      // Wait for it, then issue a fresh read so the completed charge is visible.
      await inFlight.current;
      if (getFirebaseAuth().currentUser?.uid !== current.uid) return;
      if (inFlight.current) {
      // A settlement can arrive while the initial balance request is still
      // running. Queue one fresh read instead of reusing that stale response.
      refreshQueued.current = true;
      return inFlight.current;
    }
    }

    // Set loading false immediately if it was the initial load
    // so the UI doesn't hang.
    setLoading(false);
    
    const run = (async () => {
      try {
        const idToken = await current.getIdToken();
        const [balance, usage] = await Promise.all([
          getMyBalance({ data: { idToken } }),
          getDailyChatUsage({ data: { idToken } }),
        ]);
        setTotal(balance.total);
        setDailyChat(usage);
      } catch {
        /* non-fatal — the store page still shows the real balance */
      } finally {
        inFlight.current = null;
        if (refreshQueued.current) {
          refreshQueued.current = false;
          void Promise.resolve().then(() => refreshRef.current());
        }
      }
    })();
    inFlight.current = run;
    return run;
  }, []);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!user) {
      setTotal(null);
      setDailyChat(null);
      setOpen(false);
      return;
    }
    void refresh();
  }, [user, refresh]);

  // No automatic prompt on sign-in, dashboard, or chat open. The dialog is only
  // opened by an explicit, blocked user action.

  const openUpgrade = useCallback((why?: string) => {
    // Every blocked request must produce a visible result.
    // Dismissal only closes the current dialog, it does not suppress future errors.
    setReason(why);
    setOpen(true);
  }, []);

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) {
      try {
        window.sessionStorage.setItem(DISMISS_KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
    }
  }, []);

  const ensureCredits = useCallback(
    (needed = 1) => {
      if (total === null) return true;
      if (total >= needed) return true;
      setReason(
        total > 0
          ? "This request requires more AI Credits than you currently have."
          : "You've reached your free AI usage limit for today.",
      );
      setOpen(true);
      return false;
    },
    [total],
  );

  const ensureFreeChat = useCallback(() => {
    // Unknown balance → never block; the server remains authoritative.
    if (total === null) return true;
    if (total > 0) return true;
    setReason("Your one-time welcome credits have been used. Add credits or activate a plan to continue.");
    setOpen(true);
    return false;
  }, [total]);

  const value = useMemo<CreditsState>(
    () => ({ total, dailyChat, loading, refresh, openUpgrade, ensureCredits, ensureFreeChat }),
    [total, dailyChat, loading, refresh, openUpgrade, ensureCredits, ensureFreeChat],
  );

  return (
    <CreditsContext.Provider value={value}>
      {children}
      <OutOfCreditsDialog
        open={open}
        onOpenChange={handleOpenChange}
        reason={reason}
        balance={total ?? 0}
      />
    </CreditsContext.Provider>
  );
}

export function useCredits(): CreditsState {
  const ctx = useContext(CreditsContext);
  if (!ctx) throw new Error("useCredits must be used inside <CreditsProvider>");
  return ctx;
}
