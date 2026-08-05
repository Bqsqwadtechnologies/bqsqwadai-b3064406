/**
 * Subscription & Pricing page for the premium modules.
 *
 * Business Plan and BQ Sqwad Learning are premium-only: every gate in the app
 * sends unsubscribed users here. Choosing a plan starts a 3-day free trial that
 * requires a verified payment method first, or an immediate paid subscription.
 * Auto-renewal is always on and is managed from Settings.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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
import { CurrencySelect } from "@/components/credits/CurrencySelect";
import { convertMoney, formatMoney, isCurrency } from "@/lib/currency";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  confirmPremiumCheckout,
  getPremiumCatalog,
  startPremiumCheckout,
} from "@/lib/billing.functions";

export const Route = createFileRoute("/subscribe")({
  head: () => ({
    meta: [
      { title: "Subscription & Pricing — BQ Sqwad AI Premium" },
      {
        name: "description",
        content:
          "Subscribe to BQ Sqwad AI premium modules: the Business Plan for company AI assistants and BQ Sqwad Learning for AI teachers. 3-day free trial with a verified payment method.",
      },
      { property: "og:title", content: "Subscription & Pricing — BQ Sqwad AI Premium" },
      {
        property: "og:description",
        content:
          "Business and Education are premium modules. Compare plans, billing frequency and features, then start a 3-day trial.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SubscribePage,
});

type Catalog = Awaited<ReturnType<typeof getPremiumCatalog>>;
type Plan = Catalog["plans"][number];
type Cycle = "monthly" | "termly" | "yearly";

const CYCLE_LABEL: Record<Cycle, string> = {
  monthly: "Monthly",
  termly: "Per term",
  yearly: "Yearly",
};

const money = formatMoney;

function SubscribePage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [currency, setCurrency] = useState<string>("");
  const [confirmPlan, setConfirmPlan] = useState<Plan | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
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

  // Return leg from Paystack: verify on the server before anything unlocks.
  useEffect(() => {
    if (authLoading || !user) return;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") ?? params.get("trxref");
    if (!reference) return;
    void (async () => {
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) return;
        const result = await confirmPremiumCheckout({
          data: { idToken: await current.getIdToken(), reference },
        });
        if (result.status === "completed") {
          toast.success(
            result.trial
              ? "Payment method saved — your 3-day free trial is active. You have not been charged."
              : "Payment confirmed — your subscription is active.",
          );
          await navigate({ to: result.module === "business" ? "/business" : "/learning" });
          return;
        }
        toast.error("That payment did not complete. No access was granted.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not verify that payment.");
      } finally {
        void navigate({ to: "/subscribe", replace: true });
      }
    })();
  }, [authLoading, user, navigate]);

  const onSubscribeClick = (plan: Plan) => {
    if (!user) {
      void navigate({ to: "/login" });
      return;
    }
    const already = (data?.subscriptions ?? []).some((s) => s.module === plan.module);
    if (already) {
      void checkout(plan, false);
      return;
    }
    setConfirmPlan(plan);
  };

  const checkout = async (plan: Plan, trial: boolean) => {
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

  const groups = useMemo(() => {
    const plans = data?.plans ?? [];
    return [
      {
        module: "business" as const,
        title: "Business Plan",
        blurb:
          "AI assistants trained on your company knowledge, deployed to your website, WhatsApp, Instagram, Messenger and Telegram.",
        icon: Briefcase,
        cycles: ["monthly", "yearly"] as Cycle[],
        plans: plans.filter((p) => p.module === "business"),
      },
      {
        module: "education" as const,
        title: "BQ Sqwad Learning",
        blurb:
          "Live AI teachers for any curriculum, with lessons, quizzes, streaks, certificates and child-safe mode.",
        icon: GraduationCap,
        cycles: ["monthly", "termly", "yearly"] as Cycle[],
        plans: plans.filter((p) => p.module === "education"),
      },
    ];
  }, [data]);

  const activeModules = new Set(
    (data?.subscriptions ?? []).filter((s) => s.active).map((s) => s.module),
  );

  return (
    <Layout>
      <PageHeader
        eyebrow="Subscription & Pricing"
        title="Premium modules"
        description="Business and Education are premium-only. Pick a plan, add a payment method securely, and your 3-day free trial starts immediately — with no charge during the trial."
      />

      <Section className="pt-8">
        <div className="panel flex flex-wrap items-center gap-3 p-4 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-neon" />
          <span>
            <strong className="text-foreground">
              {data?.trialDays ?? 3}-Day Free Trial — no charge today.
            </strong>{" "}
            We ask for a payment method up front and store it securely with our payment provider (we
            never see or keep your card details). Nothing is charged during the trial; when it ends
            your selected plan starts automatically and the first payment is taken then. We remind
            you before that happens, and you can turn off auto-renewal or cancel any time in{" "}
            <Link to="/settings" className="text-neon underline-offset-2 hover:underline">
              Settings → Payment methods & subscriptions
            </Link>
            .
          </span>
          {data?.paymentMethod ? (
            <Badge variant="secondary">
              Saved card {data.paymentMethod.brand} ···· {data.paymentMethod.last4}
            </Badge>
          ) : null}
        </div>

        <CurrencySelect
          value={currency || data?.baseCurrency || "USD"}
          options={data?.currencies ?? []}
          onChange={(code) => {
            setCurrency(code);
            if (typeof window !== "undefined") window.localStorage.setItem("bq-currency", code);
          }}
          className="panel mt-3 p-3"
        />
      </Section>

      {loading || authLoading ? (
        <Section className="pt-6">
          <div className="h-72 animate-pulse rounded-2xl border border-border/50 bg-card/40" />
        </Section>
      ) : (
        groups.map((group) => (
          <Section key={group.module} className="pt-8">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <group.icon className="size-4 text-neon" /> {group.title}
                  {activeModules.has(group.module) ? (
                    <Badge variant="secondary">Active</Badge>
                  ) : (
                    <Badge variant="secondary">Premium only</Badge>
                  )}
                </h2>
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

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {group.plans.map((plan) => {
                const priced = plan.prices[cycle] ?? plan.prices.monthly ?? 0;
                const shownCycle: Cycle = plan.prices[cycle] ? cycle : "monthly";
                return (
                  <div
                    key={`${plan.module}-${plan.id}`}
                    className={`panel flex flex-col p-6 ${plan.highlight ? "ring-1 ring-neon/40" : ""}`}
                  >
                    <h3 className="font-display text-lg font-bold">{plan.name}</h3>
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
                    </p>
                    <p className="text-xs text-muted-foreground">
                      billed {CYCLE_LABEL[shownCycle].toLowerCase()} · auto-renews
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
                        variant="hero"
                        size="sm"
                        className="w-full"
                        disabled={busy !== null}
                        onClick={() => onSubscribeClick(plan)}
                      >
                        {busy === `${plan.module}:${plan.id}:t` ||
                        busy === `${plan.module}:${plan.id}:p` ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          "Subscribe"
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        ))
      )}

      {data?.paymentsReady === false ? (
        <Section className="pt-0 pb-16">
          <p className="text-xs text-muted-foreground">
            Card checkout is being configured. Please try again shortly.
          </p>
        </Section>
      ) : (
        <Section className="pt-0 pb-16">
          <p className="text-xs text-muted-foreground">
            Looking for credits and personal plans instead?{" "}
            <Link to="/pricing" className="text-neon underline-offset-2 hover:underline">
              See all BQ Sqwad AI pricing
            </Link>
            .
          </p>
        </Section>
      )}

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
                if (plan) void checkout(plan, true);
              }}
            >
              {busy?.endsWith(":t") ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              Agree &amp; start free trial
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
