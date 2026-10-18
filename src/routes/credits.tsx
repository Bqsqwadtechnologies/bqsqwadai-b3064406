import { useCallback, useEffect, useMemo, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { createFileRoute } from "@tanstack/react-router";
import {
  BadgeCheck,
  Clock,
  Coins,
  CreditCard,
  Gift,
  History,
  Loader2,
  Receipt,
  ShieldCheck,
  Sparkles,
  Video,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { PublicGate } from "@/components/PublicGate";
import { PublicOverview } from "@/components/PublicOverview";
import { cn } from "@/lib/utils";
import { canonical, publicPageMeta } from "@/lib/seo";
import { formatMoney } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getFirebaseAuth } from "@/lib/firebase";
import { getCreditState } from "@/lib/credits.functions";
import { useCredits } from "@/lib/credits-context";
import {
  confirmPaystackPayment,
  getPaymentStatus,
} from "@/lib/payments.functions";
import { confirmSubscription, startSubscription } from "@/lib/subscriptions.functions";
import {
  INTERVAL_SHORT,
  creditPlansFor,
  formatNaira,
  formatUsd,
  usdFor,
  renewalSentence,
  type BqPlan,
} from "@/lib/paystack-plans";
import {
  PaymentNoticeDialog,
  type PaymentPreview,
} from "@/components/premium/PaymentNoticeDialog";
import {
  PERIOD_LABEL,
  VIDEO_LENGTHS,
  VIDEO_TIERS,
  videoCost,
  formatCredits,
  type SubscriptionPeriod,
  type VideoTier,
} from "@/lib/pricing";
import { QUALITY_LABEL, QUALITY_LEVELS, cameraRate } from "@/lib/quality-pricing";

export const Route = createFileRoute("/credits")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "AI Credit Pricing — BQ Sqwad AI" },
      {
        name: "description",
        content: "BQ Sqwad AI credit pricing: subscriptions and per-second video/camera rates.",
      },
    ],
    links: [canonical("/credits")],
  }),
  component: CreditsPage,
});

type State = Awaited<ReturnType<typeof getCreditState>>;

function CreditsPage() {
  return (
    <Layout>
      <PublicGate
        fallback={
          <PublicOverview
            eyebrow="Credit pricing"
            title="AI credits and subscriptions"
            description="Credits power video generation, live camera, AI Studio and heavier AI requests. Choose a daily, weekly, monthly or yearly credit subscription."
            items={[
              { h: "100, 250, 500 or 1,000 credits", p: "Pick the credit allowance that matches how much you generate each cycle." },
              { h: "Daily, weekly, monthly, yearly", p: "Four renewal cycles, priced in USD and converted to your local currency at checkout." },
              { h: "Usage-based metering", p: "Requests are charged from actual usage, so light conversations cost a fraction of a credit." },
              { h: "Video and camera rates", p: "Video is billed per second by quality tier, and live camera per second of session time." },
            ]}
            note="Sign in to see your balance, buy credits and view your transaction history. Balances, receipts and payment details are private to your account."
            primary={{ to: "/pricing", label: "Compare all plans" }}
          />
        }
      >
        <PageHeader
          eyebrow="AI Credits"
          title="Credits & subscriptions"
          description="See your shared account balance and usage. Website purchases are verified through Paystack; Android purchases remain in Google Play Billing inside the native app."
        />
        <Section className="py-8">
          <CreditStore />
        </Section>
      </PublicGate>
    </Layout>
  );
}

function CreditStore() {
  const { refresh: refreshBalance } = useCredits();
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const [promo, setPromo] = useState("");
  /** Payment & currency notice shown before any payment is submitted. */
  const [notice, setNotice] = useState<PaymentPreview | null>(null);
  const [noticePlan, setNoticePlan] = useState<string | null>(null);
  const [period, setPeriod] = useState<SubscriptionPeriod>("monthly");
  const [tier, setTier] = useState<VideoTier>("basic");
  const [seconds, setSeconds] = useState<number>(10);
  const [paymentsReady, setPaymentsReady] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    try {
      const idToken = await current.getIdToken();
      setState(await getCreditState({ data: { idToken } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load your credits.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void getPaymentStatus()
      .then((s) => setPaymentsReady(s.ready))
      .catch(() => setPaymentsReady(false));
  }, []);

  /* Paystack returns the buyer to /credits?reference=... — verify and deliver. */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reference = new URLSearchParams(window.location.search).get("reference");
    if (!reference) return;
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setConfirming(true);
    void (async () => {
      try {
        const idToken = await current.getIdToken();
        // Recurring subscription references are issued by the subscription
        // engine and carry their own verification + delivery path.
        if (reference.startsWith("BQSUB-")) {
          const sub = await confirmSubscription({ data: { idToken, reference } });
          if (sub.status === "completed") {
            trackEvent("subscription_completed", { plan_name: sub.planName });
            trackEvent("credit_purchase_completed", { plan_name: sub.planName });
            toast.success(`${sub.planName} is active.`, {
              description: "Your subscription will renew automatically until you cancel.",
            });
          } else if (sub.status === "pending") {
            toast.info("We are still confirming that payment. It will appear here shortly.");
          } else {
            toast.error("That payment was not completed. Nothing was charged.");
          }
          return;
        }
        const result = await confirmPaystackPayment({ data: { idToken, reference } });
        if (result.status === "completed") {
          // Only after the provider/backend confirms the transaction.
          trackEvent("credit_purchase_completed", {
            credits: result.purchase.credits,
            already_fulfilled: result.alreadyFulfilled === true,
          });
          trackEvent("subscription_completed", { credits: result.purchase.credits });
          toast.success(
            result.alreadyFulfilled
              ? "This payment was already applied to your balance."
              : `Payment confirmed — ${result.purchase.credits.toLocaleString()} credits added.`,
            { description: `Receipt ${result.purchase.receiptNo}` },
          );
        } else {
          toast.error("That payment was not completed. Nothing was charged to your balance.");
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not verify that payment.");
      } finally {
        setConfirming(false);
        window.history.replaceState({}, "", "/credits");
        await load();
        await refreshBalance().catch(() => undefined);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Step 1 — show the payment & currency notice. The figures come from the
   * server-side plan mapping (Naira, kobo-exact), so nothing here can change
   * what will actually be charged.
   */
  const reviewBuy = (plan: BqPlan) => {
    setNoticePlan(plan.planId);
    setNotice({
      planName: `${plan.name} · ${plan.credits.toLocaleString()} credits`,
      cycle: plan.billingInterval === "annually" ? "yearly" : "monthly",
      trial: false,
      noChargeNow: false,
      chargeAmount: plan.priceNaira,
      planAmount: plan.priceNaira,
      currency: "NGN",
      // Prices are listed in USD; the settlement currency is Naira, so the
      // notice must state the conversion before anything is submitted.
      listedAmount: usdFor(plan.priceNaira),
      listedCurrency: "USD",
      converted: true,
      cards: ["Visa", "Mastercard", "Verve", "American Express"],
      otherMethods: ["bank_transfer", "ussd", "apple_pay", "google_pay"],
    });
  };

  /** Step 2 — CONTINUE: Paystack's secure recurring checkout. */
  const buy = async (planId: string) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBuying(planId);
    // Safety net: never leave a payment button stuck loading.
    const unstick = window.setTimeout(() => setBuying(null), 20000);
    try {
      const idToken = await current.getIdToken();
      const result = await startSubscription({
        data: { idToken, planId, origin: window.location.origin },
      });
      trackEvent("credit_purchase_started", { plan_id: planId, currency: result.currency });
      trackEvent("subscription_started", { plan_id: planId, currency: result.currency });
      toast.success(`Redirecting to secure checkout · ${formatNaira(result.amountNaira)}`);
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start that purchase.");
      setBuying(null);
    } finally {
      window.clearTimeout(unstick);
    }
  };

  /** Naira credit plans for the selected cycle, straight from the plan mapping. */
  const subs = useMemo(() => creditPlansFor(period), [period]);

  if (loading || confirming) {
    return (
      <div className="flex flex-col items-center gap-3 py-20">
        <Loader2 className="size-6 animate-spin text-neon" />
        {confirming && <p className="text-sm text-muted-foreground">Verifying your payment…</p>}
      </div>
    );
  }
  if (!state)
    return <p className="text-sm text-muted-foreground">Credits are unavailable right now.</p>;

  const { balance, pricing, daily, transactions, purchases } = state;

  return (
    <div className="space-y-8">
      {/* Balance */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard icon={Coins} label="Available total" value={formatCredits(balance.total)} accent className="text-white" />
        <StatCard icon={BadgeCheck} label="Permanent" value={formatCredits(balance.permanent)} />
        <StatCard
          icon={Clock}
          label={balance.subscriptionExpiresAt ? `Subscription · ${new Date(balance.subscriptionExpiresAt).toLocaleDateString()}` : "Subscription"}
          value={formatCredits(balance.subscription)}
        />
        <StatCard icon={Gift} label="Trial allowance" value={formatCredits(balance.trial)} />
        <StatCard icon={Zap} label="Daily allowance" value={formatCredits(balance.daily)} />
      </div>

      {balance.total === 0 && purchases.length === 0 && (
        <div className="panel flex items-start gap-3 border-neon/40 p-4 text-sm">
          <Gift className="mt-0.5 size-4 shrink-0 text-neon" />
          <p className="text-muted-foreground">
            <span className="font-semibold text-foreground">
              Every account gets free AI requests every day.
            </span>{" "}
            Use them anywhere in BQ Sqwad AI at no cost. Choose a Daily, Weekly, Monthly or Yearly
            plan whenever you want a credit allowance for heavier work such as video, voice and live
            camera.
          </p>
        </div>
      )}

      {/* Free allowances */}
      <div className="panel p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Zap className="size-4 text-neon" /> Free every day (resets every 24 hours)
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Allowance
            label="File uploads"
            used={daily.fileUploads}
            limit={pricing.dailyLimits.fileUploads}
          />
          <Allowance
            label="Image analysis"
            used={daily.imageAnalysis}
            limit={pricing.dailyLimits.imageAnalysis}
          />
          <Allowance
            label="Homework help"
            used={daily.homeworkHelp}
            limit={pricing.dailyLimits.homeworkHelp}
          />
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          These request limits reset on the configured daily schedule. Other AI features use the
          shared credit balance above; credit-metered requests pause when the available balance
          reaches zero until an allowance renews or a verified purchase adds credits.
        </p>
      </div>

      {paymentsReady === false && (
        <div className="panel flex items-start gap-3 border-destructive/40 p-4 text-sm">
          <CreditCard className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p className="text-muted-foreground">
            Card checkout is not switched on yet. Orders can still be reserved by the team — contact
            support and we will add your credits manually.
          </p>
        </div>
      )}

      <Tabs defaultValue="subscription">
        <TabsList className="flex-wrap">
          <TabsTrigger value="subscription">Subscriptions</TabsTrigger>
          <TabsTrigger value="costs">Feature costs</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        {/* Subscriptions */}
        <TabsContent value="subscription" className="mt-5 space-y-4">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 text-neon" /> Prices are in Nigerian Naira (₦).
            Tapping Subscribe opens Paystack&apos;s secure checkout — card details are entered
            there, never in BQ Sqwad AI. Your plan activates only after Paystack confirms the
            payment, then renews automatically until you cancel.
          </p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PERIOD_LABEL) as SubscriptionPeriod[]).map((p) => (
              <Button
                key={p}
                size="sm"
                variant={period === p ? "hero" : "silver"}
                onClick={() => setPeriod(p)}
              >
                {PERIOD_LABEL[p]}
              </Button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {subs.map((s) => (
              <div
                key={s.planId}
                className={`panel flex flex-col gap-2 p-5 ${s.popular ? "glow-logo border-neon/40" : ""}`}
              >
                {s.popular && (
                  <span className="w-fit rounded-full bg-neon/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-neon uppercase">
                    Most popular
                  </span>
                )}
                <h3 className="text-sm font-semibold">{s.name}</h3>
                <p className="text-2xl font-bold text-gradient">
                  {s.credits.toLocaleString()}
                  <span className="ml-1 text-sm font-medium text-muted-foreground">credits</span>
                </p>
                <p className="text-lg font-semibold">
                  {formatUsd(usdFor(s.priceNaira))}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    {INTERVAL_SHORT[s.billingInterval]}
                  </span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Charged as {formatNaira(s.priceNaira)} — international cards are accepted.
                </p>
                {s.description ? (
                  <p className="text-xs text-muted-foreground">{s.description}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">{renewalSentence(s)}</p>
                <Button
                  variant="hero"
                  size="sm"
                  className="mt-2 h-11"
                  disabled={buying === s.planId}
                  onClick={() => reviewBuy(s)}
                >
                  {buying === s.planId ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                  Subscribe · {formatUsd(usdFor(s.priceNaira))}
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* Feature costs */}
        <TabsContent value="costs" className="mt-5 space-y-6">
          <div className="panel p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="size-4 text-neon" /> Credit cost per feature
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {pricing.features.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm"
                >
                  <span className={f.enabled ? "" : "text-muted-foreground line-through"}>
                    {f.label}
                  </span>
                  <span className="font-semibold text-neon">
                    {f.credits} {f.unit ?? "credits"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Video className="size-4 text-neon" /> AI video generation estimator
            </h3>
            <div className="flex flex-wrap gap-2">
              {VIDEO_TIERS.map((t) => (
                <Button
                  key={t}
                  size="sm"
                  variant={tier === t ? "hero" : "silver"}
                  onClick={() => setTier(t)}
                >
                  {t[0].toUpperCase() + t.slice(1)}
                </Button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {VIDEO_LENGTHS.map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={seconds === s ? "hero" : "silver"}
                  onClick={() => setSeconds(s)}
                >
                  {s} seconds
                </Button>
              ))}
            </div>
            <p className="mt-4 text-sm">
              Estimated cost:{" "}
              <span className="text-xl font-bold text-gradient">
                {videoCost(pricing, tier, seconds).toLocaleString()} credits
              </span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              You always see and confirm this cost before generation starts, and credits are only
              deducted once a generation succeeds.
            </p>
          </div>

          <div className="panel p-5">
            <h3 className="mb-2 text-sm font-semibold">Live Camera Assistant</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {QUALITY_LEVELS.map((q) => (
                <div
                  key={q}
                  className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm"
                >
                  <span>{QUALITY_LABEL[q]}</span>
                  <span className="font-semibold text-neon">
                    {cameraRate(pricing.quality, q)} credits / second
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              Max session {pricing.camera.maxSessionMinutes} minutes. Opening the camera is free —
              credits are only deducted for the seconds the AI actually processes, deduction pauses
              when you pause, and the session stops automatically at zero credits.
            </p>
          </div>
        </TabsContent>

        {/* History */}
        <TabsContent value="history" className="mt-5 space-y-6">
          <div className="panel p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Receipt className="size-4 text-neon" /> Purchases &amp; receipts
            </h3>
            {purchases.length === 0 ? (
              <p className="text-sm text-muted-foreground">No purchases yet.</p>
            ) : (
              <div className="space-y-2">
                {purchases.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm"
                  >
                    <span>
                      <span className="font-medium">{p.planName}</span>{" "}
                      <span className="text-xs text-muted-foreground">#{p.receiptNo}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {p.credits.toLocaleString()} credits · {formatMoney(p.amount, p.currency)} ·{" "}
                      <span className={p.status === "completed" ? "text-neon" : ""}>
                        {p.status}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="panel p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <History className="size-4 text-neon" /> Credit activity
            </h3>
            {transactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No credit activity yet.</p>
            ) : (
              <div className="space-y-1.5">
                {transactions.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 text-sm"
                  >
                    <span className="truncate">
                      {t.feature}
                      {t.note ? (
                        <span className="ml-2 text-xs text-muted-foreground">{t.note}</span>
                      ) : null}
                    </span>
                    <span
                      className={`shrink-0 font-semibold ${t.credits < 0 ? "text-destructive" : "text-neon"}`}
                    >
                      {t.credits > 0 ? "+" : ""}
                      {t.credits}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <PaymentNoticeDialog
        preview={notice}
        busy={buying !== null}
        onCancel={() => {
          setNotice(null);
          setNoticePlan(null);
        }}
        onContinue={() => {
          const planId = noticePlan;
          setNotice(null);
          setNoticePlan(null);
          if (planId) void buy(planId);
        }}
      />
    </div>
  );
}

function PromoField({ promo, setPromo }: { promo: string; setPromo: (v: string) => void }) {
  return (
    <div className="flex max-w-sm items-center gap-2">
      <Input
        value={promo}
        onChange={(e) => setPromo(e.target.value)}
        placeholder="Promo code (optional)"
        aria-label="Promo code"
      />
    </div>
  );
}

function Allowance({ label, used, limit }: { label: string; used: number; limit: number }) {
  const left = Math.max(0, limit - used);
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">
        {left}{" "}
        <span className="text-xs font-normal text-muted-foreground">of {limit} left today</span>
      </p>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  accent,
  className,
}: {
  icon: typeof Coins;
  label: string;
  value: string;
  accent?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("panel flex items-center gap-3 p-4", accent && "glow-logo", className)}>
      <Icon className="size-5 text-neon" />
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold">{value}</p>
      </div>
    </div>
  );
}
