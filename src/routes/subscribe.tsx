/**
 * Subscription & Pricing page for the premium modules.
 *
 * Business Plan and BQ Sqwad Learning are premium-only: every gate in the app
 * sends unsubscribed users here. Choosing a plan starts a 3-day free trial that
 * requires a verified payment method first, or an immediate paid subscription.
 * Auto-renewal is always on and is managed from Settings.
 *
 * Business and BQ Sqwad Learning are presented as two fully separate modules:
 * pick one from the selector cards, then only that module's plans and its own
 * billing-cycle control are shown.
 */
import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import { confirmPremiumCheckout } from "@/lib/billing.functions";
import { usePremiumCatalog, type ModuleId } from "@/components/premium/usePremiumCatalog";
import { ModuleSelector } from "@/components/premium/ModuleSelector";
import { BusinessPlansPanel } from "@/components/premium/BusinessPlansPanel";
import { LearningPlansPanel } from "@/components/premium/LearningPlansPanel";
import { CompanionPlansPanel } from "@/components/premium/CompanionPlansPanel";
import { TrialDialog } from "@/components/premium/TrialDialog";
import { PaymentNoticeDialog } from "@/components/premium/PaymentNoticeDialog";

export const Route = createFileRoute("/subscribe")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Subscribe — Business or BQ Sqwad Learning" },
      {
        name: "description",
        content:
          "Choose your premium module: the Business Plan for company AI assistants, or BQ Sqwad Learning for AI teachers. 3-day free trial with a verified payment method.",
      },
      { property: "og:title", content: "Subscribe — Business or BQ Sqwad Learning" },
      {
        property: "og:description",
        content:
          "Business and BQ Sqwad Learning are separate premium modules, each with its own plans and billing cycles. Start a 3-day free trial.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SubscribePage,
});

function SubscribePage() {
  const navigate = useNavigate();
  const {
    user,
    authLoading,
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

  // Return leg from Paystack: verify on the server before anything unlocks.
  useEffect(() => {
    if (authLoading || !user) return;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") ?? params.get("trxref") ?? params.get("verify_reference");
    if (!reference) return;
    void (async () => {
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) return;
        const token = await current.getIdToken();

        if (reference.startsWith("BQVERIFY_")) {
          const { confirmCardVerification } = await import("@/lib/payments.functions");
          const { activateCompanionFree } = await import("@/lib/billing.functions");
          const verifyResult = await confirmCardVerification({
            data: { idToken: token, reference },
          });
          if (verifyResult.status === "completed") {
            toast.success("Card verified successfully! Free-tier features are now unlocked.");
            await activateCompanionFree({ data: { idToken: token } }).catch(() => {});
            await navigate({ to: "/companion" });
            return;
          } else {
            toast.error("Card verification did not complete. Please retry.");
            return;
          }
        }

        const result = await confirmPremiumCheckout({
          data: { idToken: token, reference },
        });
        if (result.status === "completed") {
          toast.success(
            result.trial
              ? "Payment method saved — your 3-day free trial is active. You have not been charged."
              : "Payment confirmed — your subscription is active.",
          );
          await navigate({
            to:
              result.module === "business"
                ? "/business"
                : result.module === "companion"
                  ? "/companion"
                  : "/learning",
          });
          return;
        }
        if (result.status === "pending") {
          toast.info("We are still confirming that payment. Your plan will unlock shortly.");
        } else {
          toast.error("That payment did not complete. No access was granted.");
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not verify that payment.");
      } finally {
        void navigate({ to: "/subscribe", replace: true });
      }
    })();
  }, [authLoading, user, navigate]);

  const businessPlans = plansFor("business");
  const educationPlans = plansFor("education");
  const companionPlans = plansFor("companion");
  const trialDays = data?.trialDays ?? 3;

  return (
    <Layout>
      <PageHeader
        eyebrow="Subscription & Pricing"
        title="Pick your premium module"
        description="Business and BQ Sqwad Learning are separate, premium-only modules. Choose one below, add a payment method securely, and your 3-day free trial starts immediately — with no charge during the trial."
      />

      <Section className="pt-8">
        <div className="panel flex flex-wrap items-center gap-3 p-4 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-neon" />
          <span>
            <strong className="text-foreground">
              {data?.trialDays ?? 3}-Day Free Trial — no charge today.
            </strong>{" "}
            We ask for a payment method up front and store it securely with our payment provider (we
            never see or keep your card details). Nothing is charged during the trial; when it ends
            your selected plan starts automatically and the first payment is taken then. We remind
            you before that happens, and you can turn off auto-renewal or cancel any time in{" "}
            <Link to="/settings" className="text-neon underline-offset-2 hover:underline">
              Settings → Payment methods & subscriptions
            </Link>
            .
          </span>
          {data?.paymentMethod ? (
            <Badge variant="secondary">
              Saved card {data.paymentMethod.brand} ···· {data.paymentMethod.last4}
            </Badge>
          ) : null}
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Every plan price is shown in US dollars. Paystack handles the checkout and may charge you
          in its supported local currency at the current rate.
        </p>
      </Section>

      {loading || authLoading ? (
        <Section className="pt-6">
          <div className="h-72 animate-pulse rounded-2xl border border-border/50 bg-card/40" />
        </Section>
      ) : (
        <Section className="pt-6 space-y-8">
          <ModuleSelector active={module} onSelect={setModule} activeModules={activeModules} />

          {module === "business" && businessPlans.length > 0 ? (
            <BusinessPlansPanel
              plans={businessPlans}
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
              trialDays={trialDays}
              busyKey={busy}
              disabled={busy !== null}
              onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
              active={activeModules.has("education")}
            />
          ) : null}

          {module === "companion" ? (
            <CompanionPlansPanel
              plans={companionPlans}
              busyKey={busy}
              disabled={busy !== null}
              onSubscribe={(plan, cycle) => onSubscribeClick(plan, cycle)}
              onStartFree={() => void startCompanionFree()}
              freeBusy={freeBusy}
              active={activeModules.has("companion")}
            />
          ) : null}
        </Section>
      )}

      {data?.paymentsReady === false ? (
        <Section className="pt-0 pb-16">
          <p className="text-xs text-muted-foreground">
            Card checkout is being configured. Please try again shortly.
          </p>
        </Section>
      ) : (
        <Section className="pt-0 pb-16">
          <p className="text-xs text-muted-foreground">
            Looking for credits and personal plans instead?{" "}
            <Link to="/pricing" className="text-neon underline-offset-2 hover:underline">
              See all BQ Sqwad AI pricing
            </Link>
            .
          </p>
        </Section>
      )}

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
    </Layout>
  );
}
