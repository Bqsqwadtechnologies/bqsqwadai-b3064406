import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CurrencySelect } from "@/components/credits/CurrencySelect";
import { convertMoney, formatMoney, isCurrency, type RateTable } from "@/lib/currency";
import { getPaymentStatus } from "@/lib/payments.functions";
import {
  DEFAULT_PACKAGES,
  DEFAULT_SUBSCRIPTIONS,
  PERIOD_LABEL,
  PERIOD_SHORT,
  SUBSCRIPTION_PERIODS,
  DEFAULT_PRICING,
  type SubscriptionPeriod,
} from "@/lib/pricing";
import { cn } from "@/lib/utils";

export function PricingGrid() {
  const [period, setPeriod] = useState<SubscriptionPeriod>("monthly");
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [rates, setRates] = useState<RateTable>({});
  const [currency, setCurrency] = useState<string>("");

  // Same source of truth as the Credits page so both pricing views agree.
  useEffect(() => {
    void getPaymentStatus()
      .then((s) => {
        setCurrencies(s.currencies ?? []);
        setRates(s.rates ?? {});
        const saved =
          typeof window !== "undefined" ? window.localStorage.getItem("bq-currency") : null;
        setCurrency(
          saved && isCurrency(saved) && (s.currencies ?? []).includes(saved)
            ? saved
            : s.detectedCurrency,
        );
      })
      .catch(() => undefined);
  }, []);

  const base = DEFAULT_PRICING.currency;
  const display = currency || base;
  const price = (value: number) => formatMoney(convertMoney(value, base, display, rates), display);

  const plans = useMemo(
    () => DEFAULT_SUBSCRIPTIONS.filter((p) => p.enabled && p.period === period),
    [period],
  );

  return (
    <div className="space-y-10">
      <CurrencySelect
        value={display}
        options={currencies}
        onChange={(code) => {
          setCurrency(code);
          if (typeof window !== "undefined") window.localStorage.setItem("bq-currency", code);
        }}
        className="panel mx-auto w-fit p-3"
      />
      <div>
        <div className="mb-5 flex flex-wrap justify-center gap-2">
          {SUBSCRIPTION_PERIODS.map((p) => (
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

        {plans.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground">
            No plans on this billing period. Try another option above.
          </p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => (
              <article
                key={plan.id}
                className={cn(
                  "panel flex flex-col p-6",
                  plan.featured && "border-neon/50 shadow-[var(--glow-soft)]",
                )}
              >
                {plan.featured && (
                  <span className="mb-3 w-fit rounded-full bg-[image:var(--gradient-primary)] px-3 py-1 text-[10px] font-semibold tracking-wider text-primary-foreground uppercase">
                    Most popular
                  </span>
                )}
                <h3 className="text-base font-semibold">{plan.name}</h3>
                <p className="mt-1 text-2xl font-bold text-gradient">
                  {plan.credits.toLocaleString()}
                  <span className="ml-1 text-sm font-medium text-muted-foreground">credits</span>
                </p>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="font-display text-3xl font-bold">{price(plan.price)}</span>
                  <span className="text-sm text-muted-foreground">{PERIOD_SHORT[plan.period]}</span>
                </div>
                {plan.savingsLabel && (
                  <span className="mt-2 w-fit rounded-full border border-neon/40 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-neon uppercase">
                    {plan.savingsLabel}
                  </span>
                )}
                <p className="mt-3 flex-1 text-xs text-muted-foreground">
                  Renews {PERIOD_LABEL[plan.period].toLowerCase()}. Credits are topped up every
                  renewal and expire at the end of the period.
                </p>
                <Button
                  asChild
                  variant={plan.featured ? "hero" : "silver"}
                  size="sm"
                  className="mt-5 w-full"
                >
                  <Link to="/credits">Subscribe</Link>
                </Button>
              </article>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-1 text-center text-lg font-semibold">One-time credit packages</h3>
        <p className="mb-5 text-center text-sm text-muted-foreground">
          Pay once, use anytime — one-time credits never expire.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {DEFAULT_PACKAGES.filter((p) => p.enabled).map((pack) => (
            <article key={pack.id} className="panel flex flex-col gap-1 p-5">
              <h4 className="text-sm font-semibold">{pack.name}</h4>
              <p className="text-2xl font-bold text-gradient">
                {pack.credits.toLocaleString()}
                <span className="ml-1 text-sm font-medium text-muted-foreground">credits</span>
              </p>
              {pack.bonus > 0 && (
                <p className="text-xs text-neon">+ {pack.bonus.toLocaleString()} bonus credits</p>
              )}
              <p className="text-lg font-semibold">{price(pack.price)}</p>
              <Button asChild variant="silver" size="sm" className="mt-3 w-full">
                <Link to="/credits">Buy credits</Link>
              </Button>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
