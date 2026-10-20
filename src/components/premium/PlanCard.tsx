/**
 * A single pricing plan card shared by Business and BQ Sqwad Learning panels.
 * Computes a "Save N%" badge for yearly billing directly from the plan's own
 * monthly vs. yearly prices — no invented numbers.
 */
import { Check, ShieldCheck } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/pricing";
import type { Cycle, Plan } from "@/components/premium/usePremiumCatalog";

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

function yearlySavingsPct(plan: Plan): number | null {
  const monthly = plan.prices.monthly;
  const yearly = plan.prices.yearly;
  if (!monthly || !yearly) return null;
  const fullYear = monthly * 12;
  if (fullYear <= 0) return null;
  const pct = Math.round(((fullYear - yearly) / fullYear) * 100);
  return pct > 0 ? pct : null;
}

export function PlanCard({
  plan,
  cycle,
  trialDays,
  busyKey,
  disabled,
  onSubscribe,
  onContactSales,
  accent = "neon",
  trial = true,
}: {
  plan: Plan;
  cycle: Cycle;
  trialDays: number;
  busyKey: string | null;
  disabled: boolean;
  onSubscribe: (plan: Plan) => void;
  onContactSales?: (plan: Plan) => void;
  accent?: "neon" | "gold" | "rose";
  /** Loneliness AI has a free tier instead of a trial, so it hides the badge. */
  trial?: boolean;
}) {
  const shownCycle: Cycle = plan.prices[cycle] ? cycle : "monthly";
  const priced = plan.prices[shownCycle] ?? 0;
  const key = `${plan.module}:${plan.id}`;
  const savings = shownCycle === "yearly" ? yearlySavingsPct(plan) : null;
  const isBusy = busyKey === `${key}:t` || busyKey === `${key}:p`;
  const ring =
    accent === "gold"
      ? "ring-1 ring-yellow-400/50"
      : accent === "rose"
        ? "ring-1 ring-pink-400/50"
        : "ring-1 ring-neon/40";
  /**
   * A plan with no published price is quoted per deal — show a sales route
   * instead of inventing a number or opening a checkout that cannot succeed.
   */
  const custom = priced <= 0;

  return (
    <article
      className={`panel relative flex flex-col p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_60px_-30px_hsl(var(--primary))] ${
        plan.highlight ? ring : ""
      }`}
    >
      {plan.highlight ? (
        <Badge className="absolute -top-2.5 right-5" variant="secondary">
          Most Popular
        </Badge>
      ) : null}
      <h4 className="font-display text-lg font-bold">{plan.name}</h4>
      <p className="mt-1 text-xs text-muted-foreground">{plan.tagline}</p>
      <div className="mt-4 flex flex-wrap items-baseline gap-2">
        <p className="font-display text-2xl font-bold">
          {custom ? (
            "Custom pricing"
          ) : (
            <>
              {plan.startingAt ? (
                <span className="mr-1 text-xs font-normal text-muted-foreground">Starting at</span>
              ) : null}
              {formatPrice(priced, "USD")}
              <span className="ml-1 text-sm font-normal text-muted-foreground">
                {CYCLE_SHORT[shownCycle]}
              </span>
            </>
          )}
        </p>
        {savings && !custom ? (
          <Badge variant="secondary" className="bg-neon/15 text-neon">
            Save {savings}%
          </Badge>
        ) : null}
      </div>
      {custom ? (
        <p className="text-xs text-muted-foreground">
          Priced per deal — tell us what you need and we send a written quotation.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Billed {CYCLE_LABEL[shownCycle].toLowerCase()} in US dollars · auto-renews · cancel
          anytime
        </p>
      )}
      <ul className="mt-4 flex-1 space-y-2 text-xs">
        {plan.features.slice(0, 7).map((f) => (
          <li key={f} className="flex gap-2">
            <Check className="mt-0.5 size-3.5 shrink-0 text-neon" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 space-y-2">
        {custom ? (
          <>
            <Button
              variant="hero"
              size="sm"
              className="h-11 w-full"
              onClick={() => onContactSales?.(plan)}
            >
              Contact sales
            </Button>
            <p className="text-center text-[10px] text-muted-foreground">
              Request a custom quote — hello@bqsqwadai.com
            </p>
          </>
        ) : (
          <>
            {trial ? (
              <div className="flex justify-center">
                <Badge variant="secondary" className="gap-1 text-[10px]">
                  <ShieldCheck className="size-3" /> {trialDays}-Day Free Trial
                </Badge>
              </div>
            ) : null}
            <Button
              variant={plan.highlight ? "hero" : "silver"}
              size="sm"
              className="h-11 w-full"
              disabled={disabled}
              onClick={() => onSubscribe(plan)}
            >
              {isBusy ? <Spinner className="mr-2 size-4 animate-pulse" /> : null}
              Subscribe
            </Button>
          </>
        )}
      </div>
    </article>
  );
}
