import { Link } from "@tanstack/react-router";
import { Lock, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { featureLabel, requiredStepName, upgradePathFor, type FeatureId } from "@/lib/entitlements";

/**
 * Standard locked-capability panel (§55): says what the feature is, which plan
 * unlocks it and links straight to the right checkout — never a dead end, and
 * never an error message.
 */
export function UpgradeNotice({
  feature,
  className,
  compact = false,
}: {
  feature: FeatureId;
  className?: string;
  compact?: boolean;
}) {
  const plan = requiredStepName(feature);
  return (
    <div
      className={cn(
        "rounded-2xl border border-border/60 bg-card/60 p-6 text-center backdrop-blur",
        compact && "p-4 text-left",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary",
          compact && "mx-0 mb-2 h-8 w-8",
        )}
      >
        <Lock className={compact ? "h-4 w-4" : "h-5 w-5"} />
      </div>
      <h3 className="text-base font-semibold capitalize">{featureLabel(feature)}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Included with <span className="font-medium text-foreground">{plan}</span> and above.
      </p>
      <Button asChild size="sm" className="mt-4">
        <Link to={upgradePathFor(feature)}>
          Upgrade to {plan}
          <ArrowUpRight className="ml-1 h-4 w-4" />
        </Link>
      </Button>
    </div>
  );
}
