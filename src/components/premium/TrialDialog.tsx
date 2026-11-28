/**
 * Shared free-trial confirmation dialog for both premium modules.
 */

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Plan } from "@/components/premium/usePremiumCatalog";

export function TrialDialog({
  plan,
  trialDays,
  busy,
  onCancel,
  onConfirm,
}: {
  plan: Plan | null;
  trialDays: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={plan !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start your {trialDays}-day free trial</DialogTitle>
          <DialogDescription asChild>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-left text-sm text-muted-foreground">
              <li>Free for {trialDays} days — nothing is charged today.</li>
              <li>Your card is verified and saved securely with our payment provider.</li>
              <li>
                Billing starts automatically when the trial ends, at {plan?.name ?? "the plan"}
                &apos;s price, unless you cancel first.
              </li>
              <li>
                Cancel or turn off auto-renewal any time before the trial ends in Settings → Payment
                &amp; Subscription.
              </li>
            </ul>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 mt-6 flex flex-col-reverse gap-3 border-t border-border/80 bg-background/95 p-4 backdrop-blur-md sm:flex-row sm:justify-end sm:gap-4 z-20">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-12 w-full border-2 border-border/90 bg-muted/90 font-bold text-foreground shadow-sm hover:bg-muted active:scale-[0.98] sm:w-auto px-6 cursor-pointer"
            onClick={onCancel}
            disabled={busy}
          >
            Exit / Cancel
          </Button>
          <Button
            type="button"
            size="lg"
            data-force-dark
            className="h-12 w-full bg-blue-600 font-bold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-500 active:bg-blue-700 active:scale-[0.98] sm:w-auto px-8 cursor-pointer border border-blue-400/30"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? <Spinner className="mr-2 size-4 animate-pulse text-white" /> : null}
            Agree &amp; Start Free Trial
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
