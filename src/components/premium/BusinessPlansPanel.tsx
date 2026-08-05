/**
 * Business module pricing panel: Monthly / Yearly billing only, classic
 * dense plan grid — kept visually distinct from the Learning panel.
 */
import { useState } from "react";
import { Briefcase } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CycleTabs } from "@/components/premium/CycleTabs";
import { PlanCard } from "@/components/premium/PlanCard";
import type { Cycle, Plan } from "@/components/premium/usePremiumCatalog";

const CYCLES: Cycle[] = ["monthly", "yearly"];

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
            accent="neon"
          />
        ))}
      </div>
    </div>
  );
}
