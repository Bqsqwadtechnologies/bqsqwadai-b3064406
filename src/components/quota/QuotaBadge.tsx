import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { getFeatureQuotaStatus } from "@/lib/monthly-quota.functions";
import { MONTHLY_FREE_QUOTAS, type QuotaFeature, type QuotaStatus } from "@/lib/monthly-quota";
import { Sparkles, Zap, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function QuotaBadge({
  feature,
  className,
  refreshTrigger,
}: {
  feature: QuotaFeature;
  className?: string;
  refreshTrigger?: number | string;
}) {
  const { user } = useAuth();
  const [status, setStatus] = useState<QuotaStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const token = user ? await user.getIdToken().catch(() => undefined) : undefined;
        const res = await getFeatureQuotaStatus({
          data: {
            idToken: token,
            feature,
          },
        });
        if (!cancelled) setStatus(res);
      } catch (err) {
        if (!cancelled && feature !== "companion") {
          const spec = MONTHLY_FREE_QUOTAS[feature];
          setStatus({
            feature,
            month: "",
            hasFreeQuota: true,
            freeInputRemaining: spec.freeInputTokens,
            freeOutputRemaining: spec.freeOutputTokens,
            freeInputLimit: spec.freeInputTokens,
            freeOutputLimit: spec.freeOutputTokens,
            isUsingFreeQuota: true,
          });
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [user, feature, refreshTrigger]);

  if (feature === "companion") {
    return (
      <Badge
        variant="outline"
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium border-sky-500/30 bg-sky-500/10 text-sky-300",
          className,
        )}
        title="AI Companion turn cap: max 2,000 input tokens and 1,000 output tokens per turn."
      >
        <ShieldCheck className="h-3 w-3 text-sky-400" />
        <span>Turn Capped (2k in / 1k out)</span>
      </Badge>
    );
  }

  const isFree = status ? status.isUsingFreeQuota : true;
  const inRemaining = status?.freeInputRemaining ?? MONTHLY_FREE_QUOTAS[feature].freeInputTokens;
  const outRemaining = status?.freeOutputRemaining ?? MONTHLY_FREE_QUOTAS[feature].freeOutputTokens;

  if (isFree) {
    return (
      <Badge
        variant="outline"
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
          className,
        )}
        title={`Free monthly quota active: ${inRemaining} input / ${outRemaining} output tokens free remaining before standard account credits.`}
      >
        <Sparkles className="h-3 w-3 text-emerald-400 animate-pulse" />
        <span>Free Monthly Quota Active ({inRemaining} in / {outRemaining} out)</span>
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium border-amber-500/40 bg-amber-500/10 text-amber-300",
        className,
      )}
      title="Monthly free quota exhausted. This session is consuming account credits."
    >
      <Zap className="h-3 w-3 text-amber-400" />
      <span>Consuming Account Credits</span>
    </Badge>
  );
}
