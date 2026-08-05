/**
 * BQ Sqwad Learning pricing panel: Monthly / Term / Yearly billing, with a
 * warmer, more spacious layout distinct from the Business panel.
 */
import { useState } from "react";
import { GraduationCap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CycleTabs } from "@/components/premium/CycleTabs";
import { PlanCard } from "@/components/premium/PlanCard";
import type { Cycle, Plan } from "@/components/premium/usePremiumCatalog";

const CYCLES: Cycle[] = ["monthly", "termly", "yearly"];

export function LearningPlansPanel({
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
    <div className="animate-in fade-in slide-in-from-bottom-1 duration-300 rounded-3xl border border-yellow-400/15 bg-gradient-to-b from-yellow-400/[0.04] to-transparent p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <GraduationCap className="size-4 text-yellow-400" /> BQ Sqwad Learning
            {active ? <Badge variant="secondary">Active</Badge> : null}
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Live AI teachers for any curriculum, with lessons, quizzes, streaks, certificates and
            child-safe mode.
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
            accent="gold"
          />
        ))}
      </div>
    </div>
  );
}
