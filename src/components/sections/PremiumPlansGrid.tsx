/**
 * Business & BQ Sqwad Learning (Paystack) subscription plans, embedded on the
 * pricing page. The two modules are fully separate: pick one with the
 * selector cards, then only that module's plans and billing-cycle control
 * are shown. Prices, cycles and features all come from the server catalog;
 * checkout is started server-side and the browser is redirected to
 * Paystack's secure hosted page.
 */
import { useState } from "react";
import { CurrencySelect } from "@/components/credits/CurrencySelect";
import { ModuleSelector } from "@/components/premium/ModuleSelector";
import { BusinessPlansPanel } from "@/components/premium/BusinessPlansPanel";
import { LearningPlansPanel } from "@/components/premium/LearningPlansPanel";
import { TrialDialog } from "@/components/premium/TrialDialog";
import { usePremiumCatalog, type Cycle, type ModuleId } from "@/components/premium/usePremiumCatalog";

export function PremiumPlansGrid() {
  const {
    data,
    loading,
    busy,
    currency,
    setCurrency,
    confirmPlan,
    setConfirmPlan,
    checkout,
    onSubscribeClick,
    activeModules,
    plansFor,
  } = usePremiumCatalog();
  const [module, setModule] = useState<ModuleId>("business");

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-border/50 bg-card/40" />;
  }

  const businessPlans = plansFor("business");
  const educationPlans = plansFor("education");
  if (businessPlans.length === 0 && educationPlans.length === 0) return null;

  const rates = data?.rates ?? {};
  const trialDays = data?.trialDays ?? 3;
  const [lastCycle, setLastCycle] = null as unknown as [Cycle | null, never];

  return (
    <div className="space-y-8">
      <ModuleSelector active={module} onSelect={setModule} activeModules={activeModules} />

      <CurrencySelect
        value={currency || data?.baseCurrency || "USD"}
        options={data?.currencies ?? []}
        onChange={setCurrency}
        className="panel w-fit p-3"
      />

      {module === "business" && businessPlans.length > 0 ? (
        <BusinessPlansPanel
          plans={businessPlans}
          currency={currency}
          rates={rates}
          trialDays={trialDays}
          busyKey={busy}
          disabled={busy !== null}
          onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
          active={activeModules.has("business")}
        />
      ) : null}

      {module === "education" && educationPlans.length > 0 ? (
        <LearningPlansPanel
          plans={educationPlans}
          currency={currency}
          rates={rates}
          trialDays={trialDays}
          busyKey={busy}
          disabled={busy !== null}
          onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
          active={activeModules.has("education")}
        />
      ) : null}

      <TrialDialog
        plan={confirmPlan}
        trialDays={trialDays}
        busy={busy !== null}
        onCancel={() => setConfirmPlan(null)}
        onConfirm={() => {
          const plan = confirmPlan;
          setConfirmPlan(null);
          if (plan) void checkout(plan, "monthly", true);
        }}
      />
    </div>
  );
}
