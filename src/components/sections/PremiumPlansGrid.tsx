/**
 * Business & BQ Sqwad Learning (Paystack) subscription plans, embedded on the
 * pricing page. The two modules are fully separate: pick one with the
 * selector cards, then only that module's plans and billing-cycle control
 * are shown. Prices, cycles and features all come from the server catalog;
 * checkout is started server-side and the browser is redirected to
 * Paystack's secure hosted page.
 */
import { useState } from "react";
import { ModuleSelector } from "@/components/premium/ModuleSelector";
import { BusinessPlansPanel } from "@/components/premium/BusinessPlansPanel";
import { LearningPlansPanel } from "@/components/premium/LearningPlansPanel";
import { CompanionPlansPanel } from "@/components/premium/CompanionPlansPanel";
import { BusinessAddonsPanel } from "@/components/business/BusinessAddonsPanel";
import { TrialDialog } from "@/components/premium/TrialDialog";
import { PaymentNoticeDialog } from "@/components/premium/PaymentNoticeDialog";
import { usePremiumCatalog, type ModuleId } from "@/components/premium/usePremiumCatalog";

export function PremiumPlansGrid() {
  const {
    data,
    loading,
    busy,
    confirmPlan,
    confirmCycle,
    setConfirmPlan,
    checkout,
    onSubscribeClick,
    activeModules,
    plansFor,
    startCompanionFree,
    freeBusy,
    notice,
    noticeBusy,
    cancelNotice,
    continueNotice,
  } = usePremiumCatalog();
  const [module, setModule] = useState<ModuleId>("business");

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-border/50 bg-card/40" />;
  }

  const businessPlans = plansFor("business");
  const educationPlans = plansFor("education");
  const companionPlans = plansFor("companion");
  if (businessPlans.length === 0 && educationPlans.length === 0 && companionPlans.length === 0) {
    return null;
  }

  const rates = data?.rates ?? {};
  const trialDays = data?.trialDays ?? 3;

  return (
    <div className="bq-premium-workspace space-y-8">
      <ModuleSelector active={module} onSelect={setModule} activeModules={activeModules} />

      <p className="text-xs text-muted-foreground">
        Prices are published in US dollars. Checkout is handled by Paystack, which may charge you in
        its supported local currency at the current rate.
      </p>

      {module === "business" && activeModules.has("business") ? (
        <BusinessAddonsPanel />
      ) : module === "business" && businessPlans.length > 0 ? (
        <BusinessPlansPanel
          plans={businessPlans}
          trialDays={trialDays}
          busyKey={busy}
          disabled={busy !== null}
          onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
          active={false}
        />
      ) : null}

      {module === "education" && activeModules.has("education") ? (
        <div className="rounded-2xl border border-border/60 bg-card/50 p-5">
          <h3 className="text-base font-semibold">BQ Sqwad Learning is active</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Your existing plan is active. You cannot purchase a second Learning plan while this one is active.
            Manage renewal and billing from Settings → Payment methods & subscriptions.
          </p>
        </div>
      ) : module === "education" && educationPlans.length > 0 ? (
        <LearningPlansPanel
          plans={educationPlans}
          trialDays={trialDays}
          busyKey={busy}
          disabled={busy !== null}
          onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
          active={false}
        />
      ) : null}

      {module === "companion" && activeModules.has("companion") ? (
        <div className="rounded-2xl border border-border/60 bg-card/50 p-5">
          <h3 className="text-base font-semibold">Your Companion plan is active</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Your existing plan is active. You cannot purchase a second Companion plan while this one is active.
            Manage renewal and billing from Settings → Payment methods & subscriptions.
          </p>
        </div>
      ) : module === "companion" ? (
        <CompanionPlansPanel
          plans={companionPlans}
          busyKey={busy}
          disabled={busy !== null}
          onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
          onStartFree={() => void startCompanionFree()}
          freeBusy={freeBusy}
          active={false}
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
          if (plan) void checkout(plan, confirmCycle, true);
        }}
      />

      <PaymentNoticeDialog
        preview={notice}
        busy={noticeBusy || busy !== null}
        onCancel={cancelNotice}
        onContinue={continueNotice}
      />
    </div>
  );
}
