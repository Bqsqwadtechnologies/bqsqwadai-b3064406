/**
 * Premium Upgrades section for /learning.
 *
 * Shows each premium add-on tier with the exact capabilities it unlocks,
 * marks the learner's current tier, and lets them upgrade. The price shown
 * before charging is always the server-computed prorated quote from
 * `quoteLearningUpgrade` — never a client-side calculation — and the actual
 * charge goes through `purchaseLearningUpgrade`, which may redirect to the
 * existing /subscribe checkout flow when no saved card exists.
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, Loader2, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  purchaseLearningUpgrade,
  quoteLearningUpgrade,
  type getLearningHome,
} from "@/lib/learning.functions";

type Home = Awaited<ReturnType<typeof getLearningHome>>;
type Quote = Awaited<ReturnType<typeof quoteLearningUpgrade>>;
type PremiumTier = NonNullable<Home>["premiumTiers"][number];
type Capability = NonNullable<Home>["capabilities"][number];
type Period = "monthly" | "termly" | "yearly";

const money = (value: number) => (value <= 0 ? "Included" : `$${value.toFixed(2)}`);

export const CAPABILITY_ANCHOR_ID = "premium-upgrades";

function CapabilityRow({ capability, unlocked }: { capability: Capability; unlocked: boolean }) {
  return (
    <li className="flex items-start gap-2 text-xs">
      {unlocked ? (
        <Check className="mt-0.5 size-3.5 shrink-0 text-neon" />
      ) : (
        <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      )}
      <span className={unlocked ? "" : "text-muted-foreground"}>{capability.name}</span>
    </li>
  );
}

function TierCard({
  tier,
  capabilities,
  period,
  isCurrent,
  currentPlanId,
  onUpgraded,
}: {
  tier: PremiumTier;
  capabilities: Capability[];
  period: Period;
  isCurrent: boolean;
  currentPlanId: string;
  onUpgraded: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [quoting, setQuoting] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

  const requestQuote = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) {
      void navigate({ to: "/login" });
      return;
    }
    setQuoting(true);
    try {
      const idToken = await current.getIdToken();
      const q = await quoteLearningUpgrade({
        data: {
          idToken,
          targetPlanId: currentPlanId as "explorer" | "scholar" | "academy" | "school",
          targetPremiumTierId: tier.id,
          period,
        },
      });
      setQuote(q);
      setConfirmOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not price this upgrade.");
    } finally {
      setQuoting(false);
    }
  };

  const confirmPurchase = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current || !quote) return;
    setPurchasing(true);
    try {
      const idToken = await current.getIdToken();
      const idempotencyKey = `${tier.id}-${period}-${Date.now()}`;
      const result = await purchaseLearningUpgrade({
        data: {
          idToken,
          targetPlanId: currentPlanId as "explorer" | "scholar" | "academy" | "school",
          targetPremiumTierId: tier.id,
          period,
          quoteId: quote.quoteId,
          idempotencyKey,
        },
      });
      if (result.requiresCheckout) {
        toast.info("Add a payment method to complete this upgrade.");
        setConfirmOpen(false);
        void navigate({ to: "/subscribe" });
        return;
      }
      if (result.scheduled) {
        toast.success(`${tier.name} will start at your next billing period — nothing charged now.`);
      } else {
        toast.success(`Upgraded to ${tier.name}.`);
      }
      setConfirmOpen(false);
      setQuote(null);
      await onUpgraded();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The upgrade could not be completed.");
    } finally {
      setPurchasing(false);
    }
  };

  return (
    <div
      className={`panel flex flex-col p-6 ${isCurrent ? "ring-1 ring-neon/50" : ""}`}
      data-testid={`premium-tier-${tier.id}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-lg font-bold">{tier.name}</h3>
        {isCurrent && (
          <Badge variant="secondary" className="shrink-0">
            Current tier
          </Badge>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{tier.tagline}</p>
      <p className="mt-4 font-display text-2xl font-bold">{money(tier.priceAddOn[period])}</p>
      <p className="text-xs text-muted-foreground">
        {tier.priceAddOn[period] <= 0 ? "no add-on cost" : `per ${period.replace("ly", "")} add-on`}
      </p>
      <ul className="mt-4 flex-1 space-y-2">
        {capabilities.map((cap) => (
          <CapabilityRow
            key={cap.id}
            capability={cap}
            unlocked={tier.capabilities.includes(cap.id)}
          />
        ))}
      </ul>
      <div className="mt-4">
        {isCurrent ? (
          <Button variant="silver" size="sm" className="w-full" disabled>
            Your current tier
          </Button>
        ) : (
          <Button
            variant="hero"
            size="sm"
            className="w-full"
            onClick={() => void requestQuote()}
            disabled={quoting}
          >
            {quoting && <Loader2 className="mr-2 size-4 animate-spin" />}
            Upgrade to {tier.name}
          </Button>
        )}
      </div>

      <Dialog open={confirmOpen} onOpenChange={(open) => !purchasing && setConfirmOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review your change to {tier.name}</DialogTitle>
            <DialogDescription>{quote?.description}</DialogDescription>
          </DialogHeader>
          {quote && (
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Current plan</dt>
                <dd className="text-right font-medium">
                  {quote.currentPlanName} ({quote.currentTierName})
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">New plan</dt>
                <dd className="text-right font-medium">
                  {quote.targetPlanName} ({quote.targetTierName})
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">New plan price ({period})</dt>
                <dd className="text-right font-medium">${quote.targetPlanPrice.toFixed(2)}</dd>
              </div>
              {quote.prorated && (
                <>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">
                      New plan for your remaining {quote.remainingDays} day(s)
                    </dt>
                    <dd className="text-right font-medium">
                      ${quote.targetProratedPrice.toFixed(2)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Current entitlement credit</dt>
                    <dd className="text-right font-medium text-neon">
                      −${quote.creditApplied.toFixed(2)}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          )}
          <div className="border-t border-border/60 pt-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Amount to pay now</p>
            <p className="font-display text-3xl font-bold">
              {quote ? `$${quote.amountDue.toFixed(2)} USD` : "—"}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            {quote?.isDowngrade
              ? "Downgrades are never charged. Your current plan stays active until the end of this billing period."
              : "This exact amount is calculated and locked by our servers, then converted to your supported payment currency. If it changes before payment, the transaction is stopped."}
          </p>
          <DialogFooter>
            <Button
              variant="silver"
              size="sm"
              onClick={() => setConfirmOpen(false)}
              disabled={purchasing}
            >
              Cancel
            </Button>
            <Button
              variant="hero"
              size="sm"
              onClick={() => void confirmPurchase()}
              disabled={purchasing}
            >
              {purchasing && <Loader2 className="mr-2 size-4 animate-spin" />}
              {quote && quote.amountDue <= 0 ? "Confirm change" : "Continue to payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function PremiumUpgrades({
  home,
  period,
  reload,
}: {
  home: Home | null;
  period: Period;
  reload: () => Promise<void>;
}) {
  const tiers = home?.premiumTiers ?? [];
  const capabilities = home?.capabilities ?? [];
  const currentTierId = home?.premiumTierId ?? "standard";
  const currentPlanId = home?.entitlement?.planId ?? "explorer";

  if (tiers.length === 0) return null;

  return (
    <div id={CAPABILITY_ANCHOR_ID} className="scroll-mt-24">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Sparkles className="size-5 text-neon" />
        <h2 className="text-lg font-semibold">Premium Upgrades</h2>
      </div>
      <p className="mb-6 max-w-2xl text-sm text-muted-foreground">
        Add-on tiers unlock extra AI capabilities in Learning Studio, paid from your credits. Every capability is
        enforced on our servers, not just hidden in the UI — locked features stay locked even if the
        client is tampered with.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiers.map((tier) => (
          <TierCard
            key={tier.id}
            tier={tier}
            capabilities={capabilities}
            period={period}
            isCurrent={tier.id === currentTierId}
            currentPlanId={currentPlanId}
            onUpgraded={reload}
          />
        ))}
      </div>
    </div>
  );
}
