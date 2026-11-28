/**
 * Pre-payment "Payment & currency notice".
 *
 * Shown immediately before the payment is submitted to the provider. Every
 * figure and every card brand comes from the live provider configuration
 * (`getPaymentPreview`), so the notice never promises a method or a currency
 * behaviour that the configured route does not actually support.
 */
import { CreditCard, Loader2, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/pricing";
import { PaymentBrandStrip } from "@/components/credits/PaymentMethods";


export type PaymentPreview = {
  planName: string;
  cycle: "monthly" | "termly" | "yearly";
  trial: boolean;
  noChargeNow: boolean;
  chargeAmount: number;
  planAmount: number;
  currency: string;
  listedAmount: number;
  listedCurrency: string;
  converted: boolean;
  cards: string[];
  otherMethods: string[];
};

const CYCLE_WORD: Record<PaymentPreview["cycle"], string> = {
  monthly: "month",
  termly: "term",
  yearly: "year",
};

const METHOD_LABEL: Record<string, string> = {
  bank: "bank account",
  bank_transfer: "bank transfer",
  ussd: "USSD",
  qr: "QR",
  mobile_money: "mobile money",
  eft: "EFT",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
};

function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

export function PaymentNoticeDialog({
  preview,
  busy,
  onCancel,
  onContinue,
}: {
  preview: PaymentPreview | null;
  busy: boolean;
  onCancel: () => void;
  onContinue: () => void;
}) {
  const cards = preview?.cards ?? [];
  const others = (preview?.otherMethods ?? []).map((m) => METHOD_LABEL[m] ?? m);

  return (
    <Dialog open={preview !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <CreditCard className="size-4 shrink-0 text-neon" /> Payment &amp; currency notice
          </DialogTitle>
          <DialogDescription className="text-left text-sm">
            Please review the final amount and payment details before confirming.
          </DialogDescription>
        </DialogHeader>

        {preview ? (
          <div className="space-y-4 text-left text-sm">
            <div className="rounded-2xl border border-border/60 bg-surface/40 p-4">
              <p className="text-xs text-muted-foreground">{preview.planName}</p>
              <p className="mt-1 font-display text-2xl font-bold">
                {preview.noChargeNow
                  ? formatPrice(0, preview.currency)
                  : formatPrice(preview.chargeAmount, preview.currency)}
                <span className="ml-1 text-xs font-normal text-muted-foreground">due now</span>
              </p>
              {preview.trial ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {preview.noChargeNow
                    ? "Your saved card is already verified — nothing is charged today."
                    : "A small refundable verification charge proves your card; your trial itself is free."}{" "}
                  After the trial: {formatPrice(preview.planAmount, preview.currency)} per{" "}
                  {CYCLE_WORD[preview.cycle]}.
                </p>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Renews at {formatPrice(preview.planAmount, preview.currency)} per{" "}
                  {CYCLE_WORD[preview.cycle]} until you cancel.
                </p>
              )}
            </div>

            <ul className="space-y-2 text-muted-foreground">
              {cards.length > 0 ? (
                <li>
                  You can pay with your{" "}
                  <span className="text-foreground">{list(cards)}</span> card
                  {others.length > 0 ? <>, or by {list(others)}</> : null}.
                </li>
              ) : others.length > 0 ? (
                <li>
                  You can pay by <span className="text-foreground">{list(others)}</span>.
                </li>
              ) : (
                <li>
                  The payment page shows every method enabled for your country and card type.
                </li>
              )}
              {preview.converted ? (
                <li>
                  This plan is listed as{" "}
                  {formatPrice(preview.listedAmount, preview.listedCurrency)} and will be charged in{" "}
                  <span className="text-foreground">{preview.currency}</span> at the amount shown
                  above. You do not convert anything yourself — the conversion is applied for you,
                  and you can pay from anywhere with a supported international card or payment
                  method. Your bank may show the charge in your own currency.
                </li>
              ) : (
                <li>
                  You are charged in <span className="text-foreground">{preview.currency}</span>, the
                  same currency the price is listed in. No conversion is involved and there is
                  nothing for you to convert.
                </li>
              )}
              <li>The amount above does not change on the next screen.</li>
            </ul>

            <PaymentBrandStrip />


            <div className="flex gap-2 rounded-2xl border border-neon/30 bg-neon/5 p-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-neon" />
              <p className="text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">
                  This transaction is protected by BQ Sqwad Technologies and Paystack.
                </span>{" "}
                Payment is completed on Paystack&apos;s secure, PCI-DSS certified page — we never see
                or store your card details — and every payment is verified on our own servers before
                anything unlocks.
              </p>
            </div>
          </div>
        ) : null}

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
            onClick={onContinue}
          >
            {busy ? <Loader2 className="mr-2 size-5 animate-spin text-white" /> : null}
            Continue to Payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
