import { useMemo, useState } from "react";
import { Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getFirebaseAuth } from "@/lib/firebase";
import { startEnterpriseCheckout } from "@/lib/business.functions";
import {
  ENTERPRISE_DEFAULT_CONFIG,
  ENTERPRISE_FEATURE_KEYS,
  ENTERPRISE_OFFERED_FEATURE_KEYS,
  ENTERPRISE_FEATURE_LABEL,
  ENTERPRISE_FEATURE_PRICE,
  ENTERPRISE_LIMITS,
  clampEnterpriseConfig,
  computeEnterpriseQuote,
  type BillingCycle,
  type EnterpriseConfig,
} from "@/lib/enterprise-plan";
import { usd } from "@/lib/business-catalog";

type Props = {
  signedIn: boolean;
  trialUsed: boolean;
};

export function EnterprisePlanBuilder({ signedIn, trialUsed }: Props) {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [config, setConfig] = useState<EnterpriseConfig>(ENTERPRISE_DEFAULT_CONFIG);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Client-side preview only — the server recomputes this exact quote from
  // the exact same function before anything is charged.
  const quote = useMemo(() => computeEnterpriseQuote(clampEnterpriseConfig(config), cycle), [config, cycle]);

  const update = <K extends keyof EnterpriseConfig>(key: K, value: EnterpriseConfig[K]) =>
    setConfig((prev) => ({ ...prev, [key]: value }));

  const toggleFeature = (key: (typeof ENTERPRISE_FEATURE_KEYS)[number], enabled: boolean) =>
    setConfig((prev) => ({ ...prev, features: { ...prev.features, [key]: enabled } }));

  const idToken = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Please log in first.");
    return current.getIdToken();
  };

  const startTrial = async () => {
    setBusy(true);
    try {
      const result = await startEnterpriseCheckout({
        data: {
          idToken: await idToken(),
          cycle,
          origin: window.location.origin,
          trial: true,
          config,
        },
      });
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start your trial.");
      setBusy(false);
    }
  };

  const subscribeDirect = async () => {
    setBusy(true);
    try {
      const result = await startEnterpriseCheckout({
        data: { idToken: await idToken(), cycle, origin: window.location.origin, config },
      });
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start checkout.");
      setBusy(false);
    }
  };

  const onStartTrialClick = () => {
    if (trialUsed) {
      void subscribeDirect();
      return;
    }
    setConfirmOpen(true);
  };

  return (
    <div className="rounded-2xl border border-primary/40 bg-primary/5 p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-neon" />
            <h3 className="text-lg font-semibold">Business Enterprise (Custom)</h3>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Build exactly the plan your organisation needs — pick capacity and capabilities, see the
            price update live.
          </p>
        </div>
        <div className="inline-flex rounded-full border border-border/60 bg-card/60 p-1">
          {(["monthly", "yearly"] as BillingCycle[]).map((option) => (
            <button
              key={option}
              onClick={() => setCycle(option)}
              className={`rounded-full px-4 py-1.5 text-sm capitalize transition-colors ${
                cycle === option
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {option === "yearly" ? `Annual · Save ${quote.yearlyDiscountPercent}%` : "Monthly"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          {(
            [
              { key: "assistants" as const, label: "AI assistants", limits: ENTERPRISE_LIMITS.assistants },
              { key: "teamMembers" as const, label: "Team members", limits: ENTERPRISE_LIMITS.teamMembers },
              { key: "messages" as const, label: "AI messages / month", limits: ENTERPRISE_LIMITS.messages },
              { key: "storageGb" as const, label: "Storage (GB)", limits: ENTERPRISE_LIMITS.storageGb },
            ]
          ).map((row) => (
            <div key={row.key}>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{row.label}</span>
                <span className="font-medium">{config[row.key].toLocaleString("en-US")}</span>
              </div>
              <Slider
                className="mt-2"
                min={row.limits.min}
                max={row.limits.max}
                step={row.limits.step}
                value={[config[row.key]]}
                onValueChange={([v]) => update(row.key, v ?? config[row.key])}
              />
            </div>
          ))}

          <div className="grid gap-2 sm:grid-cols-2">
            {ENTERPRISE_OFFERED_FEATURE_KEYS.map((key) => (
              <label
                key={key}
                className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-background/40 p-3 text-xs"
              >
                <span>
                  {ENTERPRISE_FEATURE_LABEL[key]}
                  <span className="ml-1 text-muted-foreground">
                    (+{usd(ENTERPRISE_FEATURE_PRICE[key])}/mo)
                  </span>
                </span>
                <Switch
                  checked={config.features[key]}
                  onCheckedChange={(checked) => toggleFeature(key, checked)}
                />
              </label>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border/60 bg-card/60 p-4">
          <h4 className="text-sm font-semibold">Quotation summary</h4>
          <ul className="mt-3 space-y-1.5 text-xs">
            {quote.lineItems.map((item) => (
              <li key={item.label} className="flex items-baseline justify-between gap-3">
                <span className="text-muted-foreground">{item.label}</span>
                <span className="whitespace-nowrap font-medium">{usd(item.monthly)}/mo</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1 border-t border-border/50 pt-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="font-medium">{usd(quote.subtotalMonthly)}/mo</span>
            </div>
            {cycle === "yearly" && (
              <div className="flex justify-between text-neon">
                <span>Annual saving ({quote.yearlyDiscountPercent}%)</span>
                <span>-{usd(quote.yearlySavings)}/yr</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold">
              <span>Total</span>
              <span>
                {usd(quote.total)}
                {cycle === "yearly" ? "/yr" : "/mo"}
              </span>
            </div>
            <p className="text-muted-foreground">Billing cycle: {cycle}</p>
            <p className="text-muted-foreground">3-day free trial, then auto-renews unless cancelled.</p>
          </div>

          <div className="mt-4 space-y-2">
            {!trialUsed && (
              <div className="flex justify-center">
                <Badge variant="secondary" className="gap-1 text-[10px]">
                  <ShieldCheck className="size-3" /> 3-Day Free Trial
                </Badge>
              </div>
            )}
            <Button
              variant="hero"
              size="sm"
              className="w-full"
              disabled={!signedIn || busy}
              onClick={onStartTrialClick}
            >
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              {trialUsed ? "Subscribe" : "Start 3-Day Free Trial"}
            </Button>
            {!signedIn && (
              <p className="text-center text-[11px] text-muted-foreground">Log in to subscribe</p>
            )}
          </div>
        </div>
      </div>

      {/* Placeholder: another agent mounts <EnterpriseQuoteForm /> ("Request
          Enterprise Quote") here — do not import or create that component
          from this file. */}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start your 3-day free trial</DialogTitle>
            <DialogDescription asChild>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-left text-sm text-muted-foreground">
                <li>Free for 3 days — nothing is charged today.</li>
                <li>Your card is verified and saved securely with our payment provider.</li>
                <li>
                  Billing starts automatically when the trial ends, at {usd(quote.total)}
                  {cycle === "yearly" ? "/yr" : "/mo"} for this exact configuration, unless you cancel
                  first.
                </li>
                <li>
                  Cancel or turn off auto-renewal any time before the trial ends in Settings → Payment
                  &amp; Subscription.
                </li>
              </ul>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="hero"
              size="sm"
              disabled={busy}
              onClick={() => {
                setConfirmOpen(false);
                void startTrial();
              }}
            >
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              Agree &amp; start free trial
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
