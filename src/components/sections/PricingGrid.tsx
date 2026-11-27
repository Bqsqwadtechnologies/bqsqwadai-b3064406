import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_PACKAGES,
  DEFAULT_SUBSCRIPTIONS,
  PERIOD_LABEL,
  PERIOD_RENEWAL,
  PERIOD_SHORT,
  SUBSCRIPTION_PERIODS,
  formatPrice,
  type SubscriptionPeriod,
} from "@/lib/pricing";
import { usePublicConfig } from "@/lib/use-public-config";
import { cn } from "@/lib/utils";

export function PricingGrid() {
  const [period, setPeriod] = useState<SubscriptionPeriod>("monthly");
  // Live plans come from the authoritative configuration, so an administrator
  // price change is published here without a deployment. The shipped catalogue
  // is only the fallback used until the configuration has loaded.
  const { data } = usePublicConfig();
  /** Every published price is USD. Paystack settles in its own currency. */
  const price = (value: number) => formatPrice(value, "USD");

  const plans = useMemo(
    () =>
      (data?.subscriptions?.length
        ? data.subscriptions.map((p) => ({
            id: p.id,
            name: p.name,
            credits: p.credits,
            price: p.price,
            period: p.period as SubscriptionPeriod,
            featured: p.featured,
            description: p.description ?? undefined,
          }))
        : DEFAULT_SUBSCRIPTIONS.filter((p) => p.enabled)
      ).filter((p) => p.period === period),
    [data, period],
  );

  return (
    <div className="bq-premium-workspace space-y-10">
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
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
                <p className="mt-3 flex-1 text-xs text-muted-foreground">
                  {plan.description ? `${plan.description} ` : ""}
                  {PERIOD_RENEWAL[plan.period]}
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

      <section className="space-y-5">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-widest text-neon uppercase">One-time purchases</p>
          <h2 className="mt-2 text-2xl font-bold">Credit add-ons</h2>
          <p className="mt-2 text-sm text-muted-foreground">Need extra credits before your next renewal? Buy a top-up whenever you need it. Add-ons never renew automatically and can be purchased again.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {(data?.packages?.length ? data.packages : DEFAULT_PACKAGES).filter((pack) => pack.enabled).map((pack) => (
            <article key={pack.id} className="panel flex flex-col p-5">
              <h3 className="text-sm font-semibold">{pack.name}</h3>
              <p className="mt-2 text-2xl font-bold text-gradient">{pack.credits.toLocaleString()} <span className="text-sm font-medium text-muted-foreground">credits</span></p>
              <p className="mt-2 text-lg font-semibold">{price(pack.price)}</p>
              <p className="mt-2 flex-1 text-xs text-muted-foreground">One-time payment. Credits are added after payment verification.</p>
              <Button asChild variant="silver" size="sm" className="mt-4 w-full">
                <Link to="/credits">Buy add-on</Link>
              </Button>
            </article>
          ))}
        </div>
      </section>

      <p className="text-center text-xs text-muted-foreground">
        All prices are shown in US dollars. Checkout is processed securely by Paystack, which may
        charge you in its supported local currency at the current rate. One-time credit add-ons do not auto-renew.
      </p>
    </div>
  );
}
