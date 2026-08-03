import { Link } from "@tanstack/react-router";
import { Coins, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DEFAULT_PACKAGES,
  DEFAULT_SUBSCRIPTIONS,
  PERIOD_SHORT,
  formatPrice,
} from "@/lib/pricing";

/** Monthly plans are the headline offer inside the popup. */
const PLANS = DEFAULT_SUBSCRIPTIONS.filter((p) => p.enabled && p.period === "monthly").slice(0, 4);
const PACKS = DEFAULT_PACKAGES.filter((p) => p.enabled).slice(0, 4);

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
            credits. Pick a Premium plan for credits every renewal, or top up once.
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

        <div>
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Coins className="size-4 text-neon" /> Or buy a one-time credit pack
          </h4>
          <div className="grid gap-2 sm:grid-cols-4">
            {PACKS.map((pack) => (
              <div
                key={pack.id}
                className="rounded-lg border border-border/60 px-3 py-2 text-xs"
              >
                <p className="font-semibold">{pack.credits.toLocaleString()} credits</p>
                <p className="text-muted-foreground">{formatPrice(pack.price)}</p>
              </div>
            ))}
          </div>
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
