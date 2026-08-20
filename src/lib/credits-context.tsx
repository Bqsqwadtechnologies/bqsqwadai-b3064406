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
  /** Today's free AI chat request usage. */
  dailyChat: DailyChatUsage | null;
  loading: boolean;
  refresh: () => Promise<void>;
  /** Opens the upgrade popup (also called automatically when credits hit 0). */
  openUpgrade: (reason?: string) => void;
  /** Returns false and shows the upgrade popup when the balance is too low. */
  ensureCredits: (needed?: number) => boolean;
  /** Returns false and shows the upgrade popup when free chat requests are exhausted. */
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

  const refresh = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) {
      setTotal(null);
      setDailyChat(null);
      return;
    }
    if (inFlight.current) return inFlight.current;
    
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
      }
    })();
    inFlight.current = run;
    return run;
  }, []);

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
    // Unknown state → never block; the server is the source of truth.
    if (dailyChat === null) return true;
    if (dailyChat.limit <= 0) return true;
    
    // Check if free allowance is spent
    if (dailyChat.used < dailyChat.limit) return true;
    
    // Free allowance is spent — check if we have paid credits
    // Use the most recent total; if null (loading), allow the server call to handle it
    if (total === null || total > 0.001) return true;
    setReason("You've reached your free AI usage limit for today.");
    setOpen(true);
    return false;
  }, [dailyChat, total]);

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
  const ctx = typeof window !== 'undefined' ? useContext(CreditsContext) : null;
  if (!ctx && typeof window !== 'undefined') throw new Error("useCredits must be used inside <CreditsProvider>");
  return ctx || { total: null, dailyChat: null, loading: false, refresh: async () => {}, openUpgrade: () => {}, ensureCredits: () => true, ensureFreeChat: () => true };
}
