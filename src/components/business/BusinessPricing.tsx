import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Loader2, Lock, Sparkles, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/sections/Section";
import { ContactSalesDialog } from "@/components/business/ContactSalesDialog";
import { getFirebaseAuth } from "@/lib/firebase";
import { startBusinessCheckout, startBusinessTrial } from "@/lib/business.functions";
import {
  ADDON_GROUP_LABEL,
  ANNUAL_BENEFITS,
  BUSINESS_AUDIENCES,
  FEATURE_LABEL,
  featurePriceLabel,
  featureState,
  limitLabel,
  tierPrice,
  trialDaysFor,
  usd,
  yearlySavingPercent,
  type AddonGroup,
  type BillingCycle,
  type BusinessPricingConfig,
  type BusinessFeature,
} from "@/lib/business-catalog";

/** Capabilities that set BQ Sqwad AI apart — all live, all gated per tier. */
const DIFFERENTIATORS: BusinessFeature[] = [
  "multimodal",
  "unified_memory",
  "resolution_dashboard",
  "ab_testing",
  "human_handoff",
  "proactive",
  "industry_modules",
  "compliance",
  "audit_explain",
  "forecasting",
  "quick_deploy",
];

type Props = {
  pricing: BusinessPricingConfig;
  signedIn: boolean;
  trialUsed: boolean;
  onChanged: () => void | Promise<void>;
};

export function BusinessPricing({ pricing, signedIn, trialUsed, onChanged }: Props) {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [busy, setBusy] = useState<string | null>(null);
  const trialDays = trialDaysFor(pricing, cycle);

  const tiers = useMemo(() => pricing.tiers.filter((t) => t.enabled), [pricing.tiers]);
  const addonGroups = useMemo(() => {
    const groups = new Map<AddonGroup, typeof pricing.addons>();
    for (const addon of pricing.addons.filter((a) => a.enabled)) {
      const list = groups.get(addon.group) ?? [];
      list.push(addon);
      groups.set(addon.group, list);
    }
    return [...groups.entries()];
  }, [pricing.addons]);

  const idToken = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Please log in first.");
    return current.getIdToken();
  };

  const subscribe = async (tierId: string) => {
    setBusy(`pay:${tierId}`);
    try {
      const result = await startBusinessCheckout({
        data: {
          idToken: await idToken(),
          tierId,
          cycle,
          origin: window.location.origin,
        },
      });
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start checkout.");
      setBusy(null);
    }
  };

  const startTrial = async (tierId: string) => {
    setBusy(`trial:${tierId}`);
    try {
      await startBusinessTrial({ data: { idToken: await idToken(), tierId, cycle } });
      toast.success(`Your ${trialDays}-day Business trial is active.`);
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start your trial.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Section className="pt-0">
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 text-center sm:p-8">
          <Lock className="mx-auto mb-3 size-6 text-neon" />
          <h2 className="text-xl font-semibold sm:text-2xl">Business Plan is locked</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
            Subscribe to deploy real AI assistants for your company — trained on your own knowledge,
            live on your website, WhatsApp, Messenger, Instagram and Telegram.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {BUSINESS_AUDIENCES.map((audience) => (
              <Badge key={audience} variant="secondary" className="text-[11px]">
                {audience}
              </Badge>
            ))}
          </div>
          {!signedIn && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button asChild variant="hero" size="sm">
                <Link to="/signup">Create free account</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/login">Log in to subscribe</Link>
              </Button>
            </div>
          )}
        </div>
      </Section>

      <Section
        title="Business plans"
        description={`Monthly or annual billing. ${trialDaysFor(pricing, "monthly")}-day free trial on monthly, ${trialDaysFor(pricing, "yearly")}-day on annual — no charge during the trial. A payment method is stored securely so your plan can renew when the trial ends; cancel or switch auto-renewal off in Settings any time.`}
      >
        <div className="mb-6 flex justify-center">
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
                {option === "yearly" ? "Annual · 1 month free" : "Monthly"}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
          {tiers.map((tier) => {
            const price = tierPrice(tier, cycle);
            const saving = yearlySavingPercent(tier);
            return (
              <div
                key={tier.id}
                className={`flex flex-col rounded-2xl border p-5 transition-colors ${
                  tier.popular
                    ? "border-primary/60 bg-primary/5 shadow-[0_0_40px_-20px_hsl(var(--primary))]"
                    : "border-border/60 bg-card/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold">{tier.name}</h3>
                  {tier.popular && (
                    <Badge className="gap-1 text-[10px]">
                      <Star className="size-3" /> Popular
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{tier.tagline}</p>

                <div className="mt-4">
                  <p className="text-2xl font-semibold">
                    {tier.custom ? `From ${usd(price)}` : usd(price)}
                    <span className="text-sm font-normal text-muted-foreground">
                      {cycle === "yearly" ? "/yr" : "/mo"}
                    </span>
                  </p>
                  {cycle === "yearly" && saving > 0 && (
                    <p className="mt-1 text-xs text-neon">Save {saving}% vs monthly</p>
                  )}
                  {tier.custom && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      or a custom annual contract
                    </p>
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-border/50 bg-background/40 p-3 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Assistants</dt>
                    <dd className="font-medium">{limitLabel(tier.limits.assistants)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Team</dt>
                    <dd className="font-medium">{limitLabel(tier.limits.teamMembers)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Messages/mo</dt>
                    <dd className="font-medium">{limitLabel(tier.limits.messages)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Storage</dt>
                    <dd className="font-medium">
                      {tier.limits.storageGb < 0 ? "Unlimited" : `${tier.limits.storageGb} GB`}
                    </dd>
                  </div>
                </dl>

                <ul className="mt-4 flex-1 space-y-1.5 text-xs">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-neon" />
                      <span className="text-muted-foreground">{feature}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 space-y-2">
                  {tier.custom ? (
                    <ContactSalesDialog
                      defaultMessage={`We are interested in ${tier.name}.`}
                      trigger={
                        <Button variant="hero" size="sm" className="w-full">
                          Contact sales
                        </Button>
                      }
                    />
                  ) : (
                    <Button
                      variant={tier.popular ? "hero" : "silver"}
                      size="sm"
                      className="w-full"
                      disabled={!signedIn || busy !== null}
                      onClick={() => void subscribe(tier.id)}
                    >
                      {busy === `pay:${tier.id}` ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : null}
                      Subscribe {cycle === "yearly" ? "annually" : "monthly"}
                    </Button>
                  )}
                  {!tier.custom && signedIn && !trialUsed && trialDays > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full"
                      disabled={busy !== null}
                      onClick={() => void startTrial(tier.id)}
                    >
                      {busy === `trial:${tier.id}` ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <Sparkles className="mr-2 size-4" />
                      )}
                      Start {trialDays}-day free trial
                    </Button>
                  )}
                  {!signedIn && (
                    <p className="text-center text-[11px] text-muted-foreground">
                      Log in to subscribe
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section
        title="Feature comparison"
        description="Everything each Business tier includes, side by side."
        className="pt-0"
      >
        <div className="overflow-x-auto rounded-2xl border border-border/60">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-border/60 bg-card/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Capability</th>
                {tiers.map((tier) => (
                  <th key={tier.id} className="px-4 py-3">
                    {tier.name.replace("Business ", "")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                {
                  label: "AI assistants",
                  read: (t: (typeof tiers)[number]) => limitLabel(t.limits.assistants),
                },
                {
                  label: "Team members",
                  read: (t: (typeof tiers)[number]) => limitLabel(t.limits.teamMembers),
                },
                {
                  label: "AI messages / month",
                  read: (t: (typeof tiers)[number]) => limitLabel(t.limits.messages),
                },
                {
                  label: "Storage",
                  read: (t: (typeof tiers)[number]) =>
                    t.limits.storageGb < 0 ? "Unlimited" : `${t.limits.storageGb} GB`,
                },
                {
                  label: "Price (monthly)",
                  read: (t: (typeof tiers)[number]) =>
                    `${t.custom ? "from " : ""}${usd(t.monthly)}`,
                },
                {
                  label: "Price (annual)",
                  read: (t: (typeof tiers)[number]) => `${t.custom ? "custom" : usd(t.yearly)}`,
                },
              ].map((row) => (
                <tr key={row.label} className="border-b border-border/40 last:border-0">
                  <td className="px-4 py-3 text-muted-foreground">{row.label}</td>
                  {tiers.map((tier) => (
                    <td key={tier.id} className="px-4 py-3 font-medium">
                      {row.read(tier)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="What no one else gives you"
        description="Advanced capabilities most platforms charge extra for — or simply do not offer. Every one is live in the product, not on a roadmap."
        className="pt-0"
      >
        <div className="overflow-x-auto rounded-2xl border border-border/60">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-border/60 bg-card/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Capability</th>
                {tiers.map((tier) => (
                  <th key={tier.id} className="px-4 py-3">
                    {tier.name.replace("Business ", "")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DIFFERENTIATORS.map((feature) => (
                <tr key={feature} className="border-b border-border/40 last:border-0">
                  <td className="px-4 py-3 text-muted-foreground">{FEATURE_LABEL[feature]}</td>
                  {tiers.map((tier) => (
                    <td key={tier.id} className="px-4 py-3">
                      {featureState(tier.id, feature) === "included" ? (
                        <Check className="size-4 text-neon" />
                      ) : featureState(tier.id, feature) === "addon" ? (
                        <span className="whitespace-nowrap text-xs text-muted-foreground">
                          {featurePriceLabel(tier.id, feature)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Optional add-ons"
        description="Scale usage, channels and support without changing tier."
        className="pt-0"
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {addonGroups.map(([group, addons]) => (
            <div key={group} className="rounded-2xl border border-border/60 bg-card/50 p-4">
              <h3 className="text-sm font-semibold">{ADDON_GROUP_LABEL[group]}</h3>
              <ul className="mt-3 space-y-2 text-xs">
                {addons.map((addon) => (
                  <li key={addon.id} className="flex items-baseline justify-between gap-3">
                    <span className="text-muted-foreground">
                      {addon.name}
                      {addon.note ? ` (${addon.note})` : ""}
                    </span>
                    <span className="whitespace-nowrap font-medium">
                      {addon.unit === "custom" ? "from " : ""}
                      {usd(addon.price)}
                      {addon.unit === "mo" ? "/mo" : addon.unit === "once" ? " one-time" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Annual plan benefits" className="pt-0">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ANNUAL_BENEFITS.map((benefit) => (
            <div
              key={benefit}
              className="flex items-start gap-2 rounded-xl border border-border/60 bg-card/40 p-3 text-sm"
            >
              <Check className="mt-0.5 size-4 shrink-0 text-neon" />
              <span className="text-muted-foreground">{benefit}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Payments are verified server-side. Access is granted only after a confirmed payment and is
          revoked automatically when a subscription expires or is cancelled.
        </p>
      </Section>
    </>
  );
}
