/**
 * Business AI subscription tiers, embedded on the pricing page. Consumer
 * feature plans were retired in favour of the shared credit balance, and
 * Business add-ons live only inside the Business AI workspace. Prices come
 * from the server catalog; checkout is started server-side.
 */
import { Link } from "@tanstack/react-router";
import { BusinessPlansPanel } from "@/components/premium/BusinessPlansPanel";
import { TrialDialog } from "@/components/premium/TrialDialog";
import { PaymentNoticeDialog } from "@/components/premium/PaymentNoticeDialog";
import { usePremiumCatalog } from "@/components/premium/usePremiumCatalog";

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
    notice,
    noticeBusy,
    cancelNotice,
    continueNotice,
  } = usePremiumCatalog();

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-border/50 bg-card/40" />;
  }

  const businessPlans = plansFor("business");
  if (businessPlans.length === 0 && !activeModules.has("business")) {
    return null;
  }

  const trialDays = data?.trialDays ?? 3;

  return (
    <div className="bq-premium-workspace space-y-8">
      <p className="text-xs text-muted-foreground">
        Prices are published in US dollars. Checkout is handled by Paystack, which may charge you in
        its supported local currency at the current rate.
      </p>

      {activeModules.has("business") ? (
        <div className="rounded-2xl border border-border/60 bg-card/50 p-5">
          <h3 className="text-base font-semibold">Your Business AI plan is active</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Business add-ons are managed inside your Business AI workspace.
          </p>
          <Link
            to="/business"
            search={{ tab: "addons" }}
            className="mt-3 inline-flex text-sm font-medium text-neon underline-offset-2 hover:underline"
          >
            Open Business AI add-ons
          </Link>
        </div>
      ) : businessPlans.length > 0 ? (
        <BusinessPlansPanel
          plans={businessPlans}
          trialDays={trialDays}
          busyKey={busy}
          disabled={busy !== null}
          onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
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
