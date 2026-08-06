/**
 * Business module pricing panel: Monthly / Yearly billing only, classic
 * dense plan grid — kept visually distinct from the Learning panel.
 */
import { useState } from "react";
import { Briefcase, Check, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ContactSalesDialog } from "@/components/business/ContactSalesDialog";
import { Button } from "@/components/ui/button";
import { CycleTabs } from "@/components/premium/CycleTabs";
import { PlanCard } from "@/components/premium/PlanCard";
import { DEFAULT_BUSINESS_TIERS } from "@/lib/business-catalog";
import type { Cycle, Plan } from "@/components/premium/usePremiumCatalog";

const CYCLES: Cycle[] = ["monthly", "yearly"];

const ENTERPRISE = DEFAULT_BUSINESS_TIERS.find((t) => t.custom === true);

export function BusinessPlansPanel({
  plans,
  currency,
  rates,
  trialDays,
  busyKey,
  disabled,
  onSubscribe,
  active,
}: {
  plans: Plan[];
  currency: string;
  rates: Record<string, number>;
  trialDays: number;
  busyKey: string | null;
  disabled: boolean;
  onSubscribe: (plan: Plan, cycle: Cycle) => void;
  active: boolean;
}) {
  const [cycle, setCycle] = useState<Cycle>("monthly");

  return (
    <div className="animate-in fade-in slide-in-from-bottom-1 duration-300">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <Briefcase className="size-4 text-neon" /> Business Plans
            {active ? <Badge variant="secondary">Active</Badge> : null}
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            AI assistants trained on your company knowledge and deployed to your website, WhatsApp,
            Instagram, Messenger and Telegram.
          </p>
        </div>
        <CycleTabs cycles={CYCLES} value={cycle} onChange={setCycle} />
      </div>

      {cycle === "yearly" ? (
        <p className="mb-4 text-xs text-neon">Yearly billing saves 17% on every Business plan.</p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <PlanCard
            key={`${plan.module}:${plan.id}`}
            plan={plan}
            cycle={cycle}
            currency={currency}
            rates={rates}
            trialDays={trialDays}
            busyKey={busyKey}
            disabled={disabled}
            onSubscribe={(p) => onSubscribe(p, cycle)}
            accent={plan.highlight ? "gold" : "neon"}
          />
        ))}

        {ENTERPRISE ? (
          <article className="panel relative flex flex-col p-6 ring-1 ring-yellow-400/40 transition-all duration-300 hover:-translate-y-1">
            <Badge className="absolute -top-2.5 right-5 gap-1 bg-yellow-400/20 text-[10px] text-yellow-300">
              <Star className="size-3" /> Best for Large Enterprises
            </Badge>
            <h4 className="font-display text-lg font-bold">{ENTERPRISE.name}</h4>
            <p className="mt-1 text-xs text-muted-foreground">{ENTERPRISE.tagline}</p>
            <p className="mt-4 font-display text-2xl font-bold text-yellow-300">Contact Sales</p>
            <ul className="mt-4 flex-1 space-y-2 text-xs">
              {ENTERPRISE.features.slice(0, 8).map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-yellow-300" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5">
              <ContactSalesDialog
                defaultMessage="We are interested in the BQ Sqwad AI Enterprise plan."
                trigger={
                  <Button variant="silver" size="sm" className="w-full">
                    Contact sales
                  </Button>
                }
              />
            </div>
          </article>
        ) : null}
      </div>
    </div>
  );
}
