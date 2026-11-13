import { useCallback, useEffect, useState } from "react";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Check, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  confirmSolutionPayment,
  getSolutionHome,
  runTruthCheck,
  startSolutionCheckout,
} from "@/lib/solutions.functions";
import {
  priceFor,
  productById,
  type SolutionPeriod,
  type SolutionPlan,
} from "@/lib/solutions-catalog";

export const Route = createFileRoute("/truthguard")({
  head: () => ({
    meta: [
      { title: "TruthGuard AI — Fact-check any claim in seconds | BQ Sqwad AI" },
      {
        name: "description",
        content:
          "TruthGuard AI checks claims, headlines and forwarded messages against live web evidence, then explains the verdict with cited sources, a confidence score and manipulation signals.",
      },
      { property: "og:title", content: "TruthGuard AI — Fact-check any claim in seconds" },
      {
        property: "og:description",
        content:
          "Paste a claim and get a verdict, confidence score, plain-English explanation and cited sources from BQ Sqwad AI.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bqsqwadai.com/truthguard" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/truthguard" }],
  }),
  component: TruthGuardPage,
});

type Home = Awaited<ReturnType<typeof getSolutionHome>>;
type Check = Awaited<ReturnType<typeof runTruthCheck>>["check"];
type Entitlement = Awaited<ReturnType<typeof runTruthCheck>>["entitlement"];

const PRODUCT = productById("truthguard")!;

const VERDICT_STYLE: Record<string, string> = {
  true: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  "mostly-true": "border-emerald-500/30 bg-emerald-500/5 text-emerald-200",
  mixed: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  "mostly-false": "border-orange-500/40 bg-orange-500/10 text-orange-200",
  false: "border-red-500/40 bg-red-500/10 text-red-300",
  unverified: "border-border/60 bg-muted/30 text-muted-foreground",
};

const VERDICT_LABEL: Record<string, string> = {
  true: "True",
  "mostly-true": "Mostly true",
  mixed: "Mixed / needs context",
  "mostly-false": "Mostly false",
  false: "False",
  unverified: "Not enough evidence",
};

const money = (value: number) => (value <= 0 ? "Free" : `$${value.toFixed(2)}`);

function VerdictCard({ check }: { check: Check }) {
  return (
    <article className="rounded-2xl border border-border/60 bg-card/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            VERDICT_STYLE[check.verdict] ?? VERDICT_STYLE.unverified
          }`}
        >
          {VERDICT_LABEL[check.verdict] ?? "Not enough evidence"}
        </span>
        <span className="text-xs text-muted-foreground">{check.confidence}% confidence</span>
      </div>
      <p className="mt-3 text-sm font-medium text-foreground">{check.headline}</p>
      <p className="mt-2 text-sm text-muted-foreground">{check.explanation}</p>
      <p className="mt-3 rounded-lg border border-border/40 bg-muted/20 p-3 text-xs text-muted-foreground">
        Claim checked: {check.claim}
      </p>
      {check.signals.length > 0 && (
        <ul className="mt-3 space-y-1">
          {check.signals.map((signal) => (
            <li key={signal} className="flex gap-2 text-xs text-amber-200/90">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>{signal}</span>
            </li>
          ))}
        </ul>
      )}
      {check.sources.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Sources
          </p>
          <ul className="mt-2 space-y-2">
            {check.sources.map((source) => (
              <li key={source.url} className="text-xs">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="font-medium text-primary hover:underline"
                >
                  {source.title || source.url}
                </a>
                {source.snippet && (
                  <span className="block text-muted-foreground">{source.snippet}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function PlanCard({
  plan,
  period,
  currentPlanId,
  onSubscribe,
  busy,
}: {
  plan: SolutionPlan;
  period: SolutionPeriod;
  currentPlanId: string | null;
  onSubscribe: (plan: SolutionPlan) => void;
  busy: boolean;
}) {
  const price = priceFor(plan, period);
  const current = currentPlanId === plan.id;
  return (
    <div
      className={`flex flex-col rounded-2xl border p-5 transition ${
        plan.id === "truthguardfree"
          ? "border-sky-400/35 bg-sky-500/[0.045]"
          : plan.id === "tgplus"
            ? "border-cyan-400/40 bg-cyan-500/[0.055] shadow-[0_0_34px_-24px_rgba(34,211,238,0.7)]"
            : plan.id === "tgpro"
              ? "border-violet-400/40 bg-violet-500/[0.055]"
              : plan.id === "tgteam"
                ? "border-emerald-400/40 bg-emerald-500/[0.055]"
                : plan.highlight
                  ? "border-primary/50 bg-primary/5"
                  : "border-border/60 bg-card/60"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{plan.name}</h3>
        {plan.highlight && <Badge>Most popular</Badge>}
        {current && !plan.highlight && <Badge variant="secondary">Your plan</Badge>}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{plan.tagline}</p>
      <p className="mt-4 text-2xl font-semibold">
        {money(price)}
        {price > 0 && (
          <span className="text-xs font-normal text-muted-foreground">
            {period === "yearly" ? " / year" : " / month"}
          </span>
        )}
      </p>
      <ul className="mt-4 flex-1 space-y-2">
        {plan.features.map((feature) => (
          <li key={feature} className="flex gap-2 text-xs text-muted-foreground">
            <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <Button
        className="mt-5"
        variant={plan.highlight ? "default" : "outline"}
        disabled={busy || plan.monthly <= 0 || current}
        onClick={() => onSubscribe(plan)}
      >
        {current ? "Current plan" : plan.monthly <= 0 ? "Included free" : `Subscribe`}
      </Button>
    </div>
  );
}

function TruthGuardPage() {
  const { user } = useAuth();
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [claim, setClaim] = useState("");
  const [checking, setChecking] = useState(false);
  const [period, setPeriod] = useState<SolutionPeriod>("monthly");
  const [busyPlan, setBusyPlan] = useState(false);

  const token = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    return current ? current.getIdToken() : null;
  }, []);

  const load = useCallback(async () => {
    const idToken = await token();
    const data = await getSolutionHome({
      data: { productId: "truthguard", ...(idToken ? { idToken } : {}) },
    });
    setEntitlement((data as Home).entitlement ?? null);
    setChecks(((data as Home).checks ?? []) as Check[]);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, user]);

  // Returning from Paystack: verify and activate.
  useEffect(() => {
    if (typeof window === "undefined" || !user) return;
    const reference = new URLSearchParams(window.location.search).get("reference");
    if (!reference) return;
    void (async () => {
      try {
        const idToken = await token();
        if (!idToken) return;
        const result = await confirmSolutionPayment({ data: { idToken, reference } });
        if (result.status === "completed") {
          toast.success("Your TruthGuard AI plan is active.");
          await load();
        } else {
          toast.error("That payment did not complete.");
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "We could not verify that payment.");
      } finally {
        window.history.replaceState({}, "", window.location.pathname);
      }
    })();
  }, [user, token, load]);


  const submit = async () => {
    const idToken = await token();
    if (!idToken) {
      toast.error("Please sign in to run a fact check.");
      return;
    }
    if (claim.trim().length < 8) {
      toast.error("Paste a longer claim so it can be checked.");
      return;
    }
    setChecking(true);
    try {
      const result = await runTruthCheck({ data: { idToken, claim: claim.trim() } });
      setEntitlement(result.entitlement);
      setChecks((prev) => [result.check, ...prev]);
      setClaim("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That check could not be completed.");
    } finally {
      setChecking(false);
    }
  };

  const subscribe = async (plan: SolutionPlan) => {
    const idToken = await token();
    if (!idToken) {
      toast.error("Please sign in to subscribe.");
      return;
    }
    setBusyPlan(true);
    try {
      const result = await startSolutionCheckout({
        data: {
          idToken,
          productId: "truthguard",
          planId: plan.id,
          period,
          origin: window.location.origin,
        },
      });
      window.location.href = result.checkoutUrl;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Checkout could not be started.");
    } finally {
      setBusyPlan(false);
    }
  };

  return (
    <Layout>
      <PageHeader
        eyebrow="TruthGuard AI"
        title="Know what is true, in seconds"
        description={PRODUCT.description}
      />
      <Section className="pt-0"><PlanWorkspaceHero workspace="truthguard" planName={entitlement?.planName} planStatus={entitlement ? "Active" : user ? "Free access" : undefined} /></Section>

      <Section className="pt-0">
        <div className="mx-auto max-w-3xl rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-6">
          <div className="flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="size-4 text-primary" />
            Check a claim
          </div>
          <Textarea
            value={claim}
            onChange={(event) => setClaim(event.target.value)}
            placeholder="Paste a headline, forwarded message, social post or claim…"
            className="mt-3 min-h-28"
            maxLength={4000}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {entitlement
                ? entitlement.checksPerMonth < 0
                  ? `${entitlement.planName} · fair-usage unlimited checks`
                  : `${entitlement.planName} · ${entitlement.remaining} of ${entitlement.checksPerMonth} checks left this month`
                : "Sign in to run your 5 free checks this month."}
            </p>
            <Button onClick={submit} disabled={checking || !user}>
              {checking ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Checking evidence…
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 size-4" /> Check this claim
                </>
              )}
            </Button>
          </div>
          {!user && (
            <p className="mt-3 text-xs text-muted-foreground">
              <Link to="/login" className="text-primary hover:underline">
                Sign in
              </Link>{" "}
              or{" "}
              <Link to="/signup" className="text-primary hover:underline">
                create a free account
              </Link>{" "}
              to start checking claims.
            </p>
          )}
        </div>
      </Section>

      {checks.length > 0 && (
        <Section title="Your checks" className="pt-0">
          <div className="mx-auto grid max-w-3xl gap-4">
            {checks.map((check) => (
              <VerdictCard key={check.id} check={check} />
            ))}
          </div>
        </Section>
      )}

      <Section title="TruthGuard AI plans" className="pt-0">
        <div className="mb-6 flex justify-center gap-2">
          {(["monthly", "yearly"] as SolutionPeriod[]).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={period === value ? "default" : "outline"}
              onClick={() => setPeriod(value)}
            >
              {value === "yearly" ? "Yearly · save 17%" : "Monthly"}
            </Button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCT.plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              period={period}
              currentPlanId={entitlement?.planId ?? null}
              onSubscribe={subscribe}
              busy={busyPlan}
            />
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Need TruthGuard AI for a newsroom or organisation? Email{" "}
          <a href="mailto:hello@bqsqwadai.com" className="text-primary hover:underline">
            hello@bqsqwadai.com
          </a>
          .
        </p>
      </Section>
    </Layout>
  );
}
