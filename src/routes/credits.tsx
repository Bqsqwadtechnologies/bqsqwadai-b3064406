import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  BadgeCheck,
  Clock,
  Coins,
  CreditCard,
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
import { RequireAuth } from "@/components/RequireAuth";
import { CurrencySelect } from "@/components/credits/CurrencySelect";
import { convertMoney, formatMoney, isCurrency, type RateTable } from "@/lib/currency";
import { PaymentMethods, type PaymentChannel } from "@/components/credits/PaymentMethods";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getFirebaseAuth } from "@/lib/firebase";
import { getCreditState } from "@/lib/credits.functions";
import { useCredits } from "@/lib/credits-context";
import {
  confirmPaystackPayment,
  getPaymentStatus,
  startPaystackCheckout,
} from "@/lib/payments.functions";
import {
  PERIOD_LABEL,
  PERIOD_SHORT,
  VIDEO_LENGTHS,
  VIDEO_TIERS,
  videoCost,
  validityLabel,
  type SubscriptionPeriod,
  type VideoTier,
} from "@/lib/pricing";

export const Route = createFileRoute("/credits")({
  head: () => ({
    meta: [
      { title: "AI Credit Store — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Buy BQ Sqwad AI credits, subscribe to expiring credit plans, track your balance and see every transaction.",
      },
      { property: "og:title", content: "AI Credit Store — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Credit packages, subscriptions, usage history and receipts for BQ Sqwad AI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CreditsPage,
});

type State = Awaited<ReturnType<typeof getCreditState>>;

function CreditsPage() {
  return (
    <Layout>
      <RequireAuth>
        <PageHeader
          eyebrow="AI Credits"
          title="Credit Store"
          description="Top up once, or subscribe for recurring credits. Free chat, voice and translation always stay available."
        />
        <Section className="py-8">
          <CreditStore />
        </Section>
      </RequireAuth>
    </Layout>
  );
}

function CreditStore() {
  const { refresh: refreshBalance } = useCredits();
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const [promo, setPromo] = useState("");
  const [period, setPeriod] = useState<SubscriptionPeriod>("monthly");
  const [tier, setTier] = useState<VideoTier>("basic");
  const [seconds, setSeconds] = useState<number>(10);
  const [paymentsReady, setPaymentsReady] = useState<boolean | null>(null);
  const [channels, setChannels] = useState<string[]>([]);
  const [channel, setChannel] = useState<PaymentChannel | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [rates, setRates] = useState<RateTable>({});
  const [currency, setCurrency] = useState<string>("");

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
      .then((s) => {
        setPaymentsReady(s.ready);
        setChannels(s.channels ?? []);
        setCurrencies(s.currencies ?? []);
        setRates(s.rates ?? {});
        const saved =
          typeof window !== "undefined" ? window.localStorage.getItem("bq-currency") : null;
        const preferred =
          saved && isCurrency(saved) && (s.currencies ?? []).includes(saved)
            ? saved
            : s.detectedCurrency;
        setCurrency(preferred);
      })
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
        const result = await confirmPaystackPayment({ data: { idToken, reference } });
        if (result.status === "completed") {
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

  const buy = async (kind: "package" | "subscription", planId: string) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBuying(planId);
    // Safety net: never leave a payment button stuck loading.
    const unstick = window.setTimeout(() => setBuying(null), 20000);
    try {
      const idToken = await current.getIdToken();
      const result = await startPaystackCheckout({
        data: {
          idToken,
          kind,
          planId,
          promoCode: promo.trim() || undefined,
          origin: window.location.origin,
          autoRenew: kind === "subscription",
          ...(currency ? { currency } : {}),
          ...(channel ? { channel } : {}),
        },
      });
      toast.success(
        `Redirecting to secure checkout · ${formatMoney(result.amount, result.currency)}`,
      );
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start that purchase.");
      setBuying(null);
    } finally {
      window.clearTimeout(unstick);
    }
  };

  const subs = useMemo(
    () => (state?.pricing.subscriptions ?? []).filter((s) => s.enabled && s.period === period),
    [state, period],
  );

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
  const base = pricing.currency;
  const display = currency || base;
  /** Catalogue price shown in the buyer's chosen currency. */
  const price = (value: number) => formatMoney(convertMoney(value, base, display, rates), display);

  const pickCurrency = (code: string) => {
    setCurrency(code);
    if (typeof window !== "undefined") window.localStorage.setItem("bq-currency", code);
  };

  return (
    <div className="space-y-8">
      {/* Balance */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={Coins}
          label="Total credits"
          value={balance.total.toLocaleString()}
          accent
        />
        <StatCard
          icon={BadgeCheck}
          label="Never expire"
          value={balance.permanent.toLocaleString()}
        />
        <StatCard
          icon={Clock}
          label={
            balance.subscriptionExpiresAt
              ? `Expiring ${new Date(balance.subscriptionExpiresAt).toLocaleDateString()}`
              : "Subscription credits"
          }
          value={balance.subscription.toLocaleString()}
        />
      </div>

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
        <p className="mt-3 text-xs text-muted-foreground">
          AI text chat, conversations, voice chat and translation stay free for every registered
          account.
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

      <CurrencySelect
        value={display}
        options={currencies}
        onChange={pickCurrency}
        className="panel p-3"
      />

      <Tabs defaultValue="onetime">
        <TabsList className="flex-wrap">
          <TabsTrigger value="onetime">One-time credits</TabsTrigger>
          <TabsTrigger value="subscription">Subscriptions</TabsTrigger>
          <TabsTrigger value="costs">Feature costs</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        {/* One-time packages */}
        <TabsContent value="onetime" className="mt-5 space-y-4">
          <PromoField promo={promo} setPromo={setPromo} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pricing.packages
              .filter((p) => p.enabled)
              .map((p) => (
                <div key={p.id} className="panel flex flex-col gap-2 p-5">
                  <h3 className="text-sm font-semibold">{p.name}</h3>
                  <p className="text-2xl font-bold text-gradient">
                    {p.credits.toLocaleString()}
                    <span className="ml-1 text-sm font-medium text-muted-foreground">credits</span>
                  </p>
                  {p.bonus > 0 && (
                    <p className="text-xs text-neon">+ {p.bonus.toLocaleString()} bonus credits</p>
                  )}
                  <p className="text-lg font-semibold">{price(p.price)}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.validityDays && p.validityDays > 0
                      ? `Credits valid for ${validityLabel(p.validityDays).toLowerCase()}.`
                      : "Never expires."}
                  </p>
                  <Button
                    variant="hero"
                    size="sm"
                    className="mt-2"
                    disabled={buying === p.id}
                    onClick={() => void buy("package", p.id)}
                  >
                    {buying === p.id ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                    Buy Credits · {price(p.price)}
                  </Button>
                </div>
              ))}
          </div>
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5 text-neon" /> Payments are processed securely by
              Paystack. Cards are never stored on BQ Sqwad servers.
            </p>
            <PaymentMethods available={channels} selected={channel} onSelect={setChannel} />
            <p className="text-[10px] text-muted-foreground">
              Only the methods available in your country are shown at checkout. Leave nothing
              selected to see every method Paystack offers you.
            </p>
          </div>
        </TabsContent>

        {/* Subscriptions */}
        <TabsContent value="subscription" className="mt-5 space-y-4">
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
          <PromoField promo={promo} setPromo={setPromo} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {subs.map((s) => (
              <div
                key={s.id}
                className={`panel flex flex-col gap-2 p-5 ${s.featured ? "glow-logo border-neon/40" : ""}`}
              >
                {s.featured && (
                  <span className="w-fit rounded-full bg-neon/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-neon uppercase">
                    Most popular
                  </span>
                )}
                <h3 className="text-sm font-semibold">{s.name}</h3>
                {s.savingsLabel && (
                  <span className="w-fit rounded-full border border-neon/40 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-neon uppercase">
                    {s.savingsLabel}
                  </span>
                )}
                <p className="text-2xl font-bold text-gradient">
                  {s.credits.toLocaleString()}
                  <span className="ml-1 text-sm font-medium text-muted-foreground">credits</span>
                </p>
                <p className="text-lg font-semibold">
                  {price(s.price)}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    {PERIOD_SHORT[s.period]}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Renews {PERIOD_LABEL[s.period].toLowerCase()}. Credits expire at the end of each
                  period.
                </p>
                <Button
                  variant="hero"
                  size="sm"
                  className="mt-2"
                  disabled={buying === s.id}
                  onClick={() => void buy("subscription", s.id)}
                >
                  {buying === s.id ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                  Subscribe Now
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
            <p className="text-sm text-muted-foreground">
              {pricing.camera.creditsPerSecond} credit(s) per second while the camera is running ·
              max session {pricing.camera.maxSessionMinutes} minutes. Deduction pauses when you
              pause the session and stops automatically at zero credits.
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
}: {
  icon: typeof Coins;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className={`panel flex items-center gap-3 p-4 ${accent ? "glow-logo" : ""}`}>
      <Icon className="size-5 text-neon" />
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold">{value}</p>
      </div>
    </div>
  );
}
