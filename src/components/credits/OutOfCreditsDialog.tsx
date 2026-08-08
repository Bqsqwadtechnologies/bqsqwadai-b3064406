import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DEFAULT_SUBSCRIPTIONS, PERIOD_SHORT, formatPrice } from "@/lib/pricing";

/** Monthly plans are the headline offer inside the popup. */
const PLANS = DEFAULT_SUBSCRIPTIONS.filter((p) => p.enabled && p.period === "monthly").slice(0, 4);

export function OutOfCreditsDialog({
  open,
  onOpenChange,
  reason,
  balance,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason?: string;
  balance: number;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5 text-neon" /> Go Premium to keep going
          </DialogTitle>
          <DialogDescription>
            {reason ?? "You have run out of credits."} Current balance: {balance.toLocaleString()}{" "}
            credits. Pick a plan below to get a fresh batch of credits at every renewal — free chat,
            voice and translation keep working either way.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`panel flex flex-col gap-1 p-4 ${plan.featured ? "border-neon/50" : ""}`}
            >
              {plan.featured && (
                <span className="w-fit rounded-full bg-neon/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-neon uppercase">
                  Popular
                </span>
              )}
              <h3 className="text-sm font-semibold">{plan.name}</h3>
              <p className="text-lg font-bold text-gradient">
                {plan.credits.toLocaleString()}
                <span className="ml-1 text-xs font-medium text-muted-foreground">credits</span>
              </p>
              <p className="text-sm font-semibold">
                {formatPrice(plan.price)}
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  {PERIOD_SHORT[plan.period]}
                </span>
              </p>
            </div>
          ))}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="silver" onClick={() => onOpenChange(false)}>
            Not now
          </Button>
          <Button asChild variant="hero">
            <Link to="/credits" onClick={() => onOpenChange(false)}>
              See all plans & recharge
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
