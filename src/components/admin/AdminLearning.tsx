import { useEffect, useState } from "react";
import { GraduationCap, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminLearningOverview,
  adminReviewSafetyFlag,
  adminGetLearningPricing,
  adminSaveLearningPlanPricing,
  adminSaveLearningPremiumTierPricing,
  adminSaveLearningCapability,
} from "@/lib/admin-learning.functions";

type Data = Awaited<ReturnType<typeof adminLearningOverview>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

type PricingData = Awaited<ReturnType<typeof adminGetLearningPricing>>;

export function AdminLearning() {
  const [data, setData] = useState<Data | null>(null);
  const [pricing, setPricing] = useState<PricingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const idToken = await token();
      const [overview, pricingData] = await Promise.all([
        adminLearningOverview({ data: { idToken } }),
        adminGetLearningPricing({ data: { idToken } }),
      ]);
      setData(overview);
      setPricing(pricingData);
      setDenied(null);
    } catch (error) {
      setDenied(error instanceof Error ? error.message : "Access denied");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const savePlanPrice = async (planId: string, price: { monthly: number; termly: number; yearly: number }) => {
    try {
      await adminSaveLearningPlanPricing({ data: { idToken: await token(), planId, price } });
      toast.success("Plan pricing updated — live immediately.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save pricing");
    }
  };

  const saveTierPrice = async (tierId: string, price: { monthly: number; termly: number; yearly: number }) => {
    try {
      await adminSaveLearningPremiumTierPricing({ data: { idToken: await token(), tierId, price } });
      toast.success("Premium tier pricing updated — live immediately.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save pricing");
    }
  };

  const toggleCapability = async (
    capabilityId: PricingData extends null ? never : keyof NonNullable<PricingData>["capabilities"],
    enabled: boolean,
    minTier: "standard" | "plus" | "premium" | "elite",
  ) => {
    try {
      await adminSaveLearningCapability({
        data: { idToken: await token(), capabilityId: capabilityId as never, enabled, minTier },
      });
      toast.success("Capability config updated — live immediately.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save capability");
    }
  };

  if (denied) {
    return (
      <Section className="py-8">
        <div className="panel p-6 text-sm text-muted-foreground">{denied}</div>
      </Section>
    );
  }

  const review = async (id: string) => {
    try {
      await adminReviewSafetyFlag({ data: { idToken: await token(), id } });
      toast.success("Flag marked reviewed.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the flag");
    }
  };

  const o = data?.overview;
  const cards = [
    { label: "Learner profiles", value: o?.learners ?? 0 },
    { label: "Under 13", value: o?.children ?? 0 },
    { label: "Consent on file", value: o?.consented ?? 0 },
    { label: "Active plans", value: o?.activeSubscriptions ?? 0 },
    { label: "Open safety flags", value: o?.openFlags ?? 0 },
  ];

  return (
    <Section className="py-12">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <GraduationCap className="size-5 text-neon" /> BQ Sqwad Learning
        </h2>
        <Button variant="silver" size="sm" onClick={load} disabled={loading}>
          {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="panel p-6">
            <p className="font-display text-2xl font-bold">{c.value}</p>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground uppercase">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="panel p-6">
          <h3 className="mb-3 text-sm font-semibold">Active plans by tier</h3>
          {Object.keys(o?.byPlan ?? {}).length === 0 ? (
            <p className="text-sm text-muted-foreground">No paid learning plans yet.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {Object.entries(o!.byPlan).map(([plan, count]) => (
                <li key={plan} className="flex justify-between">
                  <span className="capitalize">{plan}</span>
                  <span className="text-muted-foreground">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel p-6 lg:col-span-2">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="size-4 text-destructive" /> Child-safety flags
          </h3>
          {(o?.flags ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No safety flags. 🎉</p>
          ) : (
            <ul className="divide-y divide-border/40 text-sm">
              {o!.flags.map((f) => (
                <li key={f.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{f.excerpt}</p>
                    <p className="text-xs text-muted-foreground">
                      {f.reason} · {f.side} · {f.createdAt.slice(0, 19).replace("T", " ")}
                    </p>
                  </div>
                  {f.reviewed ? (
                    <span className="text-xs text-muted-foreground">Reviewed</span>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => review(f.id)}>
                      Mark reviewed
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">Plan pricing (no redeploy needed)</h3>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {(pricing?.plans ?? []).map((plan) => (
          <PriceEditor
            key={plan.id}
            title={plan.name}
            price={plan.price}
            onSave={(price) => savePlanPrice(plan.id, price)}
          />
        ))}
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">Premium add-on tier pricing</h3>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {(pricing?.premiumTiers ?? []).map((tier) => (
          <PriceEditor
            key={tier.id}
            title={tier.name}
            price={tier.priceAddOn}
            onSave={(price) => saveTierPrice(tier.id, price)}
          />
        ))}
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">Premium AI capabilities</h3>
      <div className="panel divide-y divide-border/40 p-0">
        {Object.entries(pricing?.capabilities ?? {}).map(([id, cfg]) => (
          <div key={id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className="font-medium capitalize">{id.replace(/_/g, " ")}</span>
            <div className="flex items-center gap-2">
              <select
                value={cfg.minTier}
                onChange={(e) =>
                  toggleCapability(id as never, cfg.enabled, e.target.value as typeof cfg.minTier)
                }
                className="rounded-lg border border-border/60 bg-background/60 px-2 py-1 text-xs"
              >
                {(["standard", "plus", "premium", "elite"] as const).map((t) => (
                  <option key={t} value={t}>
                    min: {t}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant={cfg.enabled ? "silver" : "ghost"}
                onClick={() => toggleCapability(id as never, !cfg.enabled, cfg.minTier)}
              >
                {cfg.enabled ? "Enabled" : "Disabled"}
              </Button>
            </div>
          </div>
        ))}
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">Learning subscriptions</h3>
      <div className="panel overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-border/60 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Expires</th>
            </tr>
          </thead>
          <tbody>
            {(data?.subscriptions ?? []).map((s) => (
              <tr key={s.uid} className="border-b border-border/40 last:border-0">
                <td className="px-4 py-3 text-xs">{s.uid}</td>
                <td className="px-4 py-3 capitalize">{s.planId}</td>
                <td className="px-4 py-3 capitalize">{s.period}</td>
                <td className="px-4 py-3 capitalize">{s.status}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {s.expiresAt.slice(0, 10) || "—"}
                </td>
              </tr>
            ))}
            {!loading && (data?.subscriptions ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  No learning subscriptions yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function PriceEditor({
  title,
  price,
  onSave,
}: {
  title: string;
  price: { monthly: number; termly: number; yearly: number };
  onSave: (price: { monthly: number; termly: number; yearly: number }) => void;
}) {
  const [monthly, setMonthly] = useState(price.monthly);
  const [termly, setTermly] = useState(price.termly);
  const [yearly, setYearly] = useState(price.yearly);

  return (
    <div className="panel space-y-2 p-4">
      <p className="text-sm font-semibold">{title}</p>
      {[
        { label: "Monthly", value: monthly, set: setMonthly },
        { label: "Termly", value: termly, set: setTermly },
        { label: "Yearly", value: yearly, set: setYearly },
      ].map((row) => (
        <label key={row.label} className="flex items-center justify-between gap-2 text-xs">
          {row.label}
          <input
            type="number"
            min={0}
            step={0.01}
            value={row.value}
            onChange={(e) => row.set(Number(e.target.value) || 0)}
            className="w-24 rounded-lg border border-border/60 bg-background/60 px-2 py-1 text-right"
          />
        </label>
      ))}
      <Button size="sm" variant="silver" className="w-full" onClick={() => onSave({ monthly, termly, yearly })}>
        Save
      </Button>
    </div>
  );
}
