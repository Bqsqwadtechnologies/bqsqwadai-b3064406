/**
 * Billing-cycle selector (Monthly / Term / Yearly), scoped per-module so
 * Business and BQ Sqwad Learning each control their own cycle independently.
 */
import type { Cycle } from "@/components/premium/usePremiumCatalog";

const CYCLE_LABEL: Record<Cycle, string> = {
  monthly: "Monthly",
  termly: "Term",
  yearly: "Yearly",
};

export function CycleTabs({
  cycles,
  value,
  onChange,
}: {
  cycles: Cycle[];
  value: Cycle;
  onChange: (cycle: Cycle) => void;
}) {
  return (
    <div className="flex gap-1 rounded-xl border border-border/60 p-1">
      {cycles.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`rounded-lg px-3 py-1.5 text-xs transition-colors duration-150 ${
            value === c
              ? "bg-neon/20 text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {CYCLE_LABEL[c]}
        </button>
      ))}
    </div>
  );
}
