/**
 * Settings → Payment methods & subscriptions.
 *
 * This is the only place auto-renewal can be turned off: checkout never offers
 * it, per product policy. Everything shown here comes from server-verified
 * subscription records.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  cancelPremiumSubscription,
  getMyBilling,
  removeMyPaymentMethod,
  setPremiumAutoRenew,
} from "@/lib/billing.functions";

type Billing = Awaited<ReturnType<typeof getMyBilling>>;

const money = (value: number, currency: string) =>
  `${currency === "USD" ? "$" : `${currency} `}${value.toFixed(2)}`;

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";

export function SubscriptionsPanel() {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) return;
      setBilling(await getMyBilling({ data: { idToken: await current.getIdToken() } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load subscriptions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const withToken = async (run: (idToken: string) => Promise<unknown>) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBusy(true);
    try {
      await run(await current.getIdToken());
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That change could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const subs = billing?.subscriptions ?? [];
  const reminders = billing?.reminders ?? [];

  return (
    <div className="panel space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-foreground">
          <CreditCard className="size-8 text-neon" /> Payment & Subscriptions
        </h2>
        {loading ? <Loader2 className="size-6 animate-spin text-muted-foreground" /> : null}
      </div>


      {reminders.length > 0 ? (
        <div className="space-y-2">
          {reminders.map((reminder) => (
            <div
              key={reminder.id}
              className="rounded-xl border border-neon/40 bg-neon/5 p-3 text-xs"
            >
              <p className="font-medium">{reminder.title}</p>
              <p className="mt-1 text-muted-foreground">{reminder.body}</p>
            </div>
          ))}
        </div>
      ) : null}

      <p className="text-lg text-muted-foreground leading-relaxed">
        Free trials are completely free — nothing is charged while a trial is running. A payment
        method is kept on file only so your plan can renew when the trial ends. Switch auto-renewal
        off or cancel before the trial end date and you will never be charged.
      </p>


      <div className="rounded-xl border border-border/60 p-6">
        <p className="text-base font-bold uppercase tracking-wider text-white/70 mb-4">Payment method</p>

        {billing?.paymentMethod ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span className="text-lg font-medium">
              {billing.paymentMethod.brand} ···· {billing.paymentMethod.last4}
            </span>
            <span className="text-sm text-muted-foreground">
              added {day(billing.paymentMethod.addedAt)}
            </span>
            <Button asChild size="xl" variant="silver" className="h-12 px-6">
              <Link to="/subscribe">Change card</Link>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void withToken((idToken) => removeMyPaymentMethod({ data: { idToken } }))
              }
            >
              Remove
            </Button>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">
              No card saved. A verified card is required for premium modules.
            </p>
            <Button asChild size="xl" variant="hero" className="h-12 px-8">
              <Link to="/subscribe">Add payment method</Link>
            </Button>

          </div>
        )}
      </div>

      <div className="space-y-3">
        <p className="text-base font-bold uppercase tracking-wider text-white/70">Subscriptions</p>
        {subs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No premium subscriptions yet.{" "}
            <Link to="/subscribe" className="text-neon underline-offset-2 hover:underline font-medium">
              View plans
            </Link>
            .
          </p>

        ) : (
          subs.map((sub) => (
            <div key={sub.module} className="rounded-xl border border-border/60 p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-bold">{sub.label}</span>
                <Badge variant="secondary">{sub.planName || sub.planId}</Badge>
                <Badge variant="secondary">
                  {sub.trialing ? "Free trial" : sub.active ? "Active" : sub.status}
                </Badge>
                {sub.paymentFailed ? (
                  <Badge variant="destructive">Payment failed — update your card</Badge>
                ) : null}
              </div>
              <p className="mt-3 text-lg text-muted-foreground leading-relaxed">
                {sub.amount > 0 ? money(sub.amount, sub.currency) : "—"} · {sub.cycle} ·{" "}
                {sub.autoRenew ? "renews" : "ends"} {day(sub.renewsAt)}
              </p>
              <div className="mt-2 space-y-1 text-base text-muted-foreground">

                {sub.trialEndsAt ? (
                  <p>Free trial ends {day(sub.trialEndsAt)} — no charge until then.</p>
                ) : null}
                <p>
                  {sub.nextBillingAt
                    ? `Next billing date ${day(sub.nextBillingAt)} · ${
                        sub.amount > 0 ? money(sub.amount, sub.currency) : "—"
                      }`
                    : "Auto-renewal is off — no further payments will be taken."}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-3 text-lg font-bold text-white">
                  <Switch
                    className="scale-110"

                    checked={sub.autoRenew}
                    disabled={busy}
                    onCheckedChange={(next) =>
                      void withToken((idToken) =>
                        setPremiumAutoRenew({
                          data: { idToken, module: sub.module, enabled: next },
                        }),
                      )
                    }
                  />
                  Auto-renewal
                </label>
                <Button
                  size="lg"
                  variant="ghost"
                  className="h-10 px-4"

                  disabled={busy}
                  onClick={() =>
                    void withToken((idToken) =>
                      cancelPremiumSubscription({ data: { idToken, module: sub.module } }),
                    )
                  }
                >
                  Cancel subscription
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="space-y-2">
        <p className="text-base font-bold uppercase tracking-wider text-white/70 pt-4">Billing history</p>
        {(billing?.receipts ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No premium charges yet.</p>

        ) : (
          <div className="space-y-1.5">
            {(billing?.receipts ?? []).map((receipt) => (
              <div
                key={receipt.id || receipt.reference}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 px-4 py-3 text-base"
              >

                <span>
                  {day(receipt.createdAt)} · {receipt.planName} · {receipt.kind}
                </span>
                <span className={receipt.status === "paid" ? "" : "text-destructive"}>
                  {money(receipt.amount, receipt.currency)} · {receipt.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
