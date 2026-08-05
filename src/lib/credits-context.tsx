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
import { getMyBalance } from "@/lib/credits.functions";
import { useAuth } from "@/lib/auth-context";
import { OutOfCreditsDialog } from "@/components/credits/OutOfCreditsDialog";

type CreditsState = {
  /** Total usable credits (permanent + unexpired subscription credits). */
  total: number | null;
  loading: boolean;
  refresh: () => Promise<void>;
  /** Opens the upgrade popup (also called automatically when credits hit 0). */
  openUpgrade: (reason?: string) => void;
  /** Returns false and shows the upgrade popup when the balance is too low. */
  ensureCredits: (needed?: number) => boolean;
};

const CreditsContext = createContext<CreditsState | null>(null);

export function CreditsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [total, setTotal] = useState<number | null>(null);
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
      return;
    }
    if (inFlight.current) return inFlight.current;
    setLoading(true);
    const run = (async () => {
      try {
        const idToken = await current.getIdToken();
        const balance = await getMyBalance({ data: { idToken } });
        setTotal(balance.total);
      } catch {
        /* non-fatal — the store page still shows the real balance */
      } finally {
        setLoading(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, []);

  useEffect(() => {
    if (!user) {
      setTotal(null);
      setOpen(false);
      return;
    }
    void refresh();
  }, [user, refresh]);

  // Automatically prompt the moment the balance reaches zero.
  useEffect(() => {
    if (user && total === 0) {
      setReason("You have run out of credits.");
      setOpen(true);
    }
  }, [user, total]);

  const openUpgrade = useCallback((why?: string) => {
    setReason(why);
    setOpen(true);
  }, []);

  const ensureCredits = useCallback(
    (needed = 1) => {
      if (total === null) return true;
      if (total >= needed) return true;
      setReason(
        needed > 1
          ? `This action needs ${needed} credits — you have ${total}.`
          : "You have run out of credits.",
      );
      setOpen(true);
      return false;
    },
    [total],
  );

  const value = useMemo<CreditsState>(
    () => ({ total, loading, refresh, openUpgrade, ensureCredits }),
    [total, loading, refresh, openUpgrade, ensureCredits],
  );

  return (
    <CreditsContext.Provider value={value}>
      {children}
      <OutOfCreditsDialog open={open} onOpenChange={setOpen} reason={reason} balance={total ?? 0} />
    </CreditsContext.Provider>
  );
}

export function useCredits(): CreditsState {
  const ctx = useContext(CreditsContext);
  if (!ctx) throw new Error("useCredits must be used inside <CreditsProvider>");
  return ctx;
}
