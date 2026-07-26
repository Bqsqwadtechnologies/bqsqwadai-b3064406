import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { plans } from "@/lib/site-data";
import { cn } from "@/lib/utils";

export function PricingGrid() {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {plans.map((plan) => (
        <article
          key={plan.name}
          className={cn(
            "panel flex flex-col p-7",
            plan.featured && "border-neon/50 shadow-[var(--glow-soft)] lg:scale-[1.03]",
          )}
        >
          {plan.featured && (
            <span className="mb-3 self-start rounded-full bg-[image:var(--gradient-primary)] px-3 py-1 text-[11px] font-semibold tracking-wider text-primary-foreground uppercase">
              Most popular
            </span>
          )}
          <h3 className="text-lg font-semibold">{plan.name} Plan</h3>
          <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
          <div className="mt-5 flex items-baseline gap-2">
            <span className="font-display text-4xl font-bold">{plan.price}</span>
            <span className="text-sm text-muted-foreground">{plan.period}</span>
          </div>
          <ul className="mt-6 flex-1 space-y-3">
            {plan.features.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-neon" />
                <span className="text-muted-foreground">{f}</span>
              </li>
            ))}
          </ul>
          <Button
            asChild
            variant={plan.featured ? "hero" : "silver"}
            size="lg"
            className="mt-7 w-full"
          >
            <Link to={plan.name === "Business" ? "/contact" : "/signup"}>{plan.cta}</Link>
          </Button>
        </article>
      ))}
    </div>
  );
}