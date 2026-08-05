/**
 * Business & Education (Paystack) subscription plans, rendered as clickable
 * "Subscribe Now" cards. Prices, cycles and features all come from the server
 * catalog; checkout is started server-side and the browser is redirected to
 * Paystack's secure hosted page.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Briefcase, Check, GraduationCap, Loader2, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { getPremiumCatalog, startPremiumCheckout } from "@/lib/billing.functions";
import { CurrencySelect } from "@/components/credits/CurrencySelect";
import { convertMoney, formatMoney, isCurrency } from "@/lib/currency";

type Catalog = Awaited<ReturnType<typeof getPremiumCatalog>>;
type Plan = Catalog["plans"][number];
type Cycle = "monthly" | "termly" | "yearly";

const CYCLE_LABEL: Record<Cycle, string> = {
  monthly: "Monthly",
  termly: "Per term",
  yearly: "Yearly",
};
const CYCLE_SHORT: Record<Cycle, string> = {
  monthly: "/month",
  termly: "/term",
  yearly: "/year",
};

const money = formatMoney;

export function PremiumPlansGrid() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [currency, setCurrency] = useState<string>("");
  const [confirmPlan, setConfirmPlan] = useState<Plan | null>(null);

  const load = useCallback(async () => {
    try {
      const current = getFirebaseAuth().currentUser;
      const idToken = current ? await current.getIdToken() : undefined;
      const catalog = await getPremiumCatalog({ data: idToken ? { idToken } : {} });
      setData(catalog);
      const saved =
        typeof window !== "undefined" ? window.localStorage.getItem("bq-currency") : null;
      setCurrency(
        saved && isCurrency(saved) && catalog.currencies.includes(saved)
          ? saved
          : catalog.detectedCurrency,
      );
    } catch {
      // Non-fatal: the grid simply shows nothing rather than blocking the page.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, user?.uid]);

  const subscribe = async (plan: Plan, trial: boolean) => {
    if (!user) {
      void navigate({ to: "/login" });
      return;
    }
    const key = `${plan.module}:${plan.id}`;
    setBusy(key);
    // Safety net: never leave a payment button stuck in a loading state.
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
          ...(currency ? { currency } : {}),
          origin: window.location.origin,
        },
      });
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start checkout.");
      setBusy(null);
    } finally {
      window.clearTimeout(unstick);
    }
  };

  const onSubscribeClick = (plan: Plan) => {
    if (!user) {
      void navigate({ to: "/login" });
      return;
    }
    const already = (data?.subscriptions ?? []).some((s) => s.module === plan.module);
    if (already) {
      void subscribe(plan, false);
      return;
    }
    setConfirmPlan(plan);
  };

  const groups = useMemo(() => {
    const plans = data?.plans ?? [];
    return [
      {
        module: "business" as const,
        title: "Business Plans",
        blurb:
          "AI assistants trained on your company knowledge and deployed to your website, WhatsApp, Instagram, Messenger and Telegram.",
        icon: Briefcase,
        cycles: ["monthly", "yearly"] as Cycle[],
        plans: plans.filter((p) => p.module === "business"),
      },
      {
        module: "education" as const,
        title: "Educational Plans",
        blurb:
          "Live AI teachers for any curriculum, with lessons, quizzes, streaks, certificates and child-safe mode.",
        icon: GraduationCap,
        cycles: ["monthly", "termly", "yearly"] as Cycle[],
        plans: plans.filter((p) => p.module === "education"),
      },
    ].filter((g) => g.plans.length > 0);
  }, [data]);

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-border/50 bg-card/40" />;
  }
  if (groups.length === 0) return null;

  const activeModules = new Set(
    (data?.subscriptions ?? []).filter((s) => s.active).map((s) => s.module),
  );

  return (
    <div className="space-y-12">
      <CurrencySelect
        value={currency || data?.baseCurrency || "USD"}
        options={data?.currencies ?? []}
        onChange={(code) => {
          setCurrency(code);
          if (typeof window !== "undefined") window.localStorage.setItem("bq-currency", code);
        }}
        className="panel w-fit p-3"
      />
      {groups.map((group) => (
        <div key={group.module}>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <group.icon className="size-4 text-neon" /> {group.title}
                {activeModules.has(group.module) ? <Badge variant="secondary">Active</Badge> : null}
              </h3>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{group.blurb}</p>
            </div>
            <div className="flex gap-1 rounded-xl border border-border/60 p-1">
              {group.cycles.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCycle(c)}
                  className={`rounded-lg px-3 py-1.5 text-xs transition-colors ${
                    cycle === c ? "bg-neon/20 text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {CYCLE_LABEL[c]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.plans.map((plan) => {
              const shownCycle: Cycle = plan.prices[cycle] ? cycle : "monthly";
              const priced = plan.prices[shownCycle] ?? 0;
              const key = `${plan.module}:${plan.id}`;
              return (
                <article
                  key={key}
                  className={`panel flex flex-col p-6 ${plan.highlight ? "ring-1 ring-neon/40" : ""}`}
                >
                  <h4 className="font-display text-lg font-bold">{plan.name}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{plan.tagline}</p>
                  <p className="mt-4 font-display text-2xl font-bold">
                    {money(
                      convertMoney(
                        priced,
                        plan.currency,
                        currency || plan.currency,
                        data?.rates ?? {},
                      ),
                      currency || plan.currency,
                    )}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">
                      {CYCLE_SHORT[shownCycle]}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Billed {CYCLE_LABEL[shownCycle].toLowerCase()} · auto-renews · cancel anytime
                  </p>
                  <ul className="mt-4 flex-1 space-y-2 text-xs">
                    {plan.features.slice(0, 7).map((f) => (
                      <li key={f} className="flex gap-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-neon" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-5 space-y-2">
                    <div className="flex justify-center">
                      <Badge variant="secondary" className="gap-1 text-[10px]">
                        <ShieldCheck className="size-3" /> {data?.trialDays ?? 3}-Day Free Trial
                      </Badge>
                    </div>
                    <Button
                      variant={plan.highlight ? "hero" : "silver"}
                      size="sm"
                      className="w-full"
                      disabled={busy !== null}
                      onClick={() => onSubscribeClick(plan)}
                    >
                      {busy === key ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                      Subscribe
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ))}

      <Dialog open={confirmPlan !== null} onOpenChange={(open) => !open && setConfirmPlan(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start your {data?.trialDays ?? 3}-day free trial</DialogTitle>
            <DialogDescription asChild>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-left text-sm text-muted-foreground">
                <li>Free for {data?.trialDays ?? 3} days — nothing is charged today.</li>
                <li>Your card is verified and saved securely with our payment provider.</li>
                <li>
                  Billing starts automatically when the trial ends, at{" "}
                  {confirmPlan?.name ?? "the plan"}
                  &apos;s price, unless you cancel first.
                </li>
                <li>
                  Cancel or turn off auto-renewal any time before the trial ends in Settings →
                  Payment &amp; Subscription.
                </li>
              </ul>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmPlan(null)}
              disabled={busy !== null}
            >
              Cancel
            </Button>
            <Button
              variant="hero"
              size="sm"
              disabled={busy !== null}
              onClick={() => {
                const plan = confirmPlan;
                setConfirmPlan(null);
                if (plan) void subscribe(plan, true);
              }}
            >
              {busy !== null ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              Agree &amp; start free trial
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
