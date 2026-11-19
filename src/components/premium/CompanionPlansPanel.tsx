/**
 * Loneliness AI (companion) pricing panel. A permanently free tier sits beside
 * four paid tiers, billed monthly or yearly — no trial, because Free never ends.
 */
import { useState } from "react";
import { Check, Heart, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CycleTabs } from "@/components/premium/CycleTabs";
import { PlanCard } from "@/components/premium/PlanCard";
import { COMPANION_PLANS } from "@/lib/companion-catalog";
import type { Cycle, Plan } from "@/components/premium/usePremiumCatalog";

const CYCLES: Cycle[] = ["monthly", "yearly"];
const FREE = COMPANION_PLANS[0];

export function CompanionPlansPanel({
  plans,
  busyKey,
  disabled,
  onSubscribe,
  onStartFree,
  freeBusy,
  active,
}: {
  plans: Plan[];
  busyKey: string | null;
  disabled: boolean;
  onSubscribe: (plan: Plan, cycle: Cycle) => void;
  onStartFree?: () => void;
  freeBusy?: boolean;
  active: boolean;
}) {
  const [cycle, setCycle] = useState<Cycle>("monthly");

  return (
    <div className="animate-in fade-in slide-in-from-bottom-1 duration-300 rounded-3xl border border-pink-400/15 bg-gradient-to-b from-pink-400/[0.05] to-transparent p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <Heart className="size-4 text-pink-400" /> Loneliness AI
            {active ? <Badge variant="secondary">Active</Badge> : null}
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            A warm companion for text, voice and avatar conversation — with memory you fully
            control. Start free and upgrade only if you want more.
          </p>
        </div>
        <CycleTabs cycles={CYCLES} value={cycle} onChange={setCycle} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article className="panel flex flex-col p-6">
          <h4 className="font-display text-lg font-bold">{FREE.name}</h4>
          <p className="mt-1 text-xs text-muted-foreground">{FREE.tagline}</p>
          <p className="mt-4 font-display text-2xl font-bold">
            $0.00
            <span className="ml-1 text-sm font-normal text-muted-foreground">/month</span>
          </p>
          <p className="text-xs text-muted-foreground">Free forever · card verification unlocks this feature tier</p>
          <div className="mt-3 rounded-xl border border-border/60 bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">One-time $1.00 card verification</p>
            <p className="mt-1 leading-relaxed">
              A one-time $1.00 card verification is required to unlock this free feature tier. This is separate from paid subscriptions, which only charge the selected plan price. Your signup credits remain available without card verification. Once verified, your card is linked to this account for future payments.
            </p>
          </div>
          <ul className="mt-4 flex-1 space-y-2 text-xs">
            {FREE.features.map((f) => (
              <li key={f} className="flex gap-2">
                <Check className="mt-0.5 size-3.5 shrink-0 text-neon" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <Button
            variant="silver"
            size="sm"
            className="mt-5 h-11 w-full"
            disabled={freeBusy === true}
            onClick={() => onStartFree?.()}
          >
            {freeBusy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
            {active ? "Active" : "Verify card ($1.00) & unlock free plan"}
          </Button>
        </article>

        {plans.map((plan) => (
          <PlanCard
            key={`${plan.module}:${plan.id}`}
            plan={plan}
            cycle={cycle}
            trialDays={0}
            trial={false}
            busyKey={busyKey}
            disabled={disabled}
            onSubscribe={(p) => onSubscribe(p, cycle)}
            accent="rose"
          />
        ))}
      </div>
    </div>
  );
}
