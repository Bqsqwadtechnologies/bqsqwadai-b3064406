import { Coins, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuotaBadge } from "@/components/quota/QuotaBadge";
import { useAuth } from "@/lib/auth-context";
import { useCredits } from "@/lib/credits-context";
import type { QuotaFeature } from "@/lib/monthly-quota";
import { cn } from "@/lib/utils";

function formatCredits(value: number) {
  return value.toLocaleString(undefined, { maximumFractionDigits: value < 10 ? 2 : 0 });
}

/**
 * Compact credit balance with an in-place top-up action. Opening the top-up
 * keeps the user inside the feature instead of sending them to a catalogue.
 */
export function CreditBalancePill({
  className,
  featureName,
}: {
  className?: string;
  featureName?: string;
}) {
  const { user } = useAuth();
  const { total, openUpgrade } = useCredits();
  if (!user) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/60 py-0.5 pl-2.5 pr-1 text-[11px] font-medium",
        className,
      )}
    >
      <Coins className="size-3 text-neon" aria-hidden />
      <span aria-label="Credit balance">
        {total === null ? "…" : `${formatCredits(total)} credits`}
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-6 gap-1 rounded-full px-2 text-[11px]"
        onClick={() =>
          openUpgrade(
            featureName
              ? `Add credits to keep using ${featureName}.`
              : "Add credits to keep going.",
          )
        }
      >
        <Plus className="size-3" aria-hidden /> Top up
      </Button>
    </span>
  );
}

/**
 * Two-sided usage display: the feature's free monthly allowance (when it has
 * one) next to the shared credit balance that funds usage beyond it.
 */
export function FeatureCreditBar({
  quotaFeature,
  featureName,
  refreshTrigger,
  className,
}: {
  quotaFeature?: QuotaFeature;
  featureName?: string;
  refreshTrigger?: number | string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {quotaFeature && <QuotaBadge feature={quotaFeature} refreshTrigger={refreshTrigger} />}
      <CreditBalancePill featureName={featureName} />
    </div>
  );
}
