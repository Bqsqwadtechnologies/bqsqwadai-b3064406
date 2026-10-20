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
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant="hero" size="sm" disabled={busy} onClick={onConfirm}>
            {busy ? <Spinner className="mr-2 size-4 animate-pulse" /> : null}
            Agree &amp; start free trial
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
