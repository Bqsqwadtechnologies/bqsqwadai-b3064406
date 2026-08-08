/**
 * Shared data/checkout logic for the Business & BQ Sqwad Learning subscription
 * surfaces (used by both the standalone /subscribe page and the pricing page's
 * embedded plans grid). Keeps loading, currency, trial-confirmation and
 * checkout behaviour identical in both places.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  activateCompanionFree,
  getPremiumCatalog,
  startPremiumCheckout,
} from "@/lib/billing.functions";

export type Catalog = Awaited<ReturnType<typeof getPremiumCatalog>>;
export type Plan = Catalog["plans"][number];
export type Cycle = "monthly" | "termly" | "yearly";
export type ModuleId = "business" | "education" | "companion";

export function usePremiumCatalog() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmPlan, setConfirmPlan] = useState<Plan | null>(null);
  const [confirmCycle, setConfirmCycle] = useState<Cycle>("monthly");
  const [freeBusy, setFreeBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const current = getFirebaseAuth().currentUser;
      const idToken = current ? await current.getIdToken() : undefined;
      const catalog = await getPremiumCatalog({ data: idToken ? { idToken } : {} });
      setData(catalog);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    void load();
  }, [authLoading, load, user?.uid]);

  const checkout = useCallback(
    async (plan: Plan, cycle: Cycle, trial: boolean) => {
      if (!user) {
        void navigate({ to: "/login" });
        return;
      }
      const key = `${plan.module}:${plan.id}:${trial ? "t" : "p"}`;
      setBusy(key);
      // Safety net: a payment button must never stay stuck in a loading state.
      const unstick = window.setTimeout(() => setBusy(null), 20000);
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) throw new Error("Please sign in again.");
        const result = await startPremiumCheckout({
          data: {
            idToken: await current.getIdToken(),
            module: plan.module,
            planId: plan.id,
            cycle: plan.prices[cycle] ? cycle : "monthly",
            trial,
            origin: window.location.origin,
          },
        });
        if (result.checkoutUrl) {
          window.location.href = result.checkoutUrl;
          return;
        }
        // The card saved on this account was reused — no second verification.
        toast.success(`Your ${result.planName} trial is active.`);
        setBusy(null);
        window.location.reload();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not start checkout.");
        setBusy(null);
      } finally {
        window.clearTimeout(unstick);
      }
    },
    [navigate, user],
  );

  const onSubscribeClick = useCallback(
    (plan: Plan, cycle: Cycle) => {
      if (!user) {
        void navigate({ to: "/login" });
        return;
      }
      // Loneliness AI has a free tier instead of a trial: go straight to payment.
      if (plan.module === "companion") {
        void checkout(plan, cycle, false);
        return;
      }
      const already = (data?.subscriptions ?? []).some((s) => s.module === plan.module);
      if (already) {
        void checkout(plan, cycle, false);
        return;
      }
      setConfirmCycle(cycle);
      setConfirmPlan(plan);
    },
    [checkout, data?.subscriptions, navigate, user],
  );

  const activeModules = useMemo(
    () => new Set((data?.subscriptions ?? []).filter((s) => s.active).map((s) => s.module)),
    [data?.subscriptions],
  );

  const plansFor = useCallback(
    (module: ModuleId) => (data?.plans ?? []).filter((p) => p.module === module),
    [data?.plans],
  );

  /** Grants the permanently free Loneliness AI plan — no card, no checkout. */
  const startCompanionFree = useCallback(async () => {
    if (!user) {
      void navigate({ to: "/login" });
      return;
    }
    setFreeBusy(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      const result = await activateCompanionFree({ data: { idToken: await current.getIdToken() } });
      toast.success(`${result.planName} is active.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start the free plan.");
    } finally {
      setFreeBusy(false);
    }
  }, [load, navigate, user]);

  return {
    user,
    authLoading,
    data,
    loading,
    busy,
    confirmPlan,
    confirmCycle,
    setConfirmPlan,
    checkout,
    onSubscribeClick,
    activeModules,
    plansFor,
    startCompanionFree,
    freeBusy,
  };
}
