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
  getPaymentPreview,
  startPremiumCheckout,
} from "@/lib/billing.functions";
import type { PaymentPreview } from "@/components/premium/PaymentNoticeDialog";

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
  const [notice, setNotice] = useState<PaymentPreview | null>(null);
  const [noticeBusy, setNoticeBusy] = useState(false);
  const [pending, setPending] = useState<{ plan: Plan; cycle: Cycle; trial: boolean } | null>(null);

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

  const runCheckout = useCallback(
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

  /**
   * Every payment passes through the payment & currency notice first: we read
   * the real charge amount, currency and available methods from the provider
   * configuration, show them, and only submit after the user taps Continue.
   */
  const checkout = useCallback(
    async (plan: Plan, cycle: Cycle, trial: boolean) => {
      if (!user) {
        void navigate({ to: "/login" });
        return;
      }
      setNoticeBusy(true);
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) throw new Error("Please sign in again.");
        const preview = await getPaymentPreview({
          data: {
            idToken: await current.getIdToken(),
            module: plan.module,
            planId: plan.id,
            cycle: plan.prices[cycle] ? cycle : "monthly",
            trial,
          },
        });
        setPending({ plan, cycle, trial });
        setNotice(preview);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not prepare your payment.");
      } finally {
        setNoticeBusy(false);
      }
    },
    [navigate, user],
  );

  const cancelNotice = useCallback(() => {
    setNotice(null);
    setPending(null);
  }, []);

  /** CONTINUE → the existing, unchanged provider checkout with the same amount. */
  const continueNotice = useCallback(() => {
    const next = pending;
    setNotice(null);
    setPending(null);
    if (next) void runCheckout(next.plan, next.cycle, next.trial);
  }, [pending, runCheckout]);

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
      const already = (data?.subscriptions ?? []).some((s) => s.module === plan.module && s.active);
      if (already) {
        toast.info("Your plan is already active. Manage it in Settings or choose an available add-on instead.");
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

  /** Grants the free Loneliness AI plan — requires one-time $0.50 card verification to prevent multi-account abuse. */
  const startCompanionFree = useCallback(async () => {
    if (!user) {
      void navigate({ to: "/login" });
      return;
    }
    setFreeBusy(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      const token = await current.getIdToken();
      try {
        const result = await activateCompanionFree({ data: { idToken: token } });
        toast.success(`${result.planName} is active.`);
        await load();
      } catch (activationErr) {
        const msg = activationErr instanceof Error ? activationErr.message : String(activationErr);
        if (msg.toLowerCase().includes("card verification required") || msg.toLowerCase().includes("verification")) {
          const { startCardVerification } = await import("@/lib/payments.functions");
          const init = await startCardVerification({
            data: {
              idToken: token,
              origin: window.location.origin,
            },
          });
          if (init.alreadyVerified) {
            const retry = await activateCompanionFree({ data: { idToken: token } });
            toast.success(`${retry.planName} is active.`);
            await load();
            return;
          }
          if (init.checkoutUrl) {
            toast.info("Redirecting to one-time $0.50 anti-abuse card verification...");
            window.location.assign(init.checkoutUrl);
            return;
          }
        }
        throw activationErr;
      }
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
    notice,
    noticeBusy,
    cancelNotice,
    continueNotice,
  };
}
