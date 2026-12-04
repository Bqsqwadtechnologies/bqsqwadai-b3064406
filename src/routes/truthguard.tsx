import { useCallback, useEffect, useState } from "react";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Coins, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { FeatureCreditBar } from "@/components/credits/FeatureCreditBar";
import { useCredits } from "@/lib/credits-context";
import { getConsumerModePricing } from "@/lib/pricing-modes.functions";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { confirmSolutionPayment, getSolutionHome, runTruthCheck } from "@/lib/solutions.functions";
import { productById } from "@/lib/solutions-catalog";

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

function formatMultiplier(value: number) {
  return `${Number.isInteger(value) ? value : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}×`;
}

function friendlyTruthGuardError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("not enough credits") || message.includes("insufficient") || message.includes("out of credits") || message.includes("top up")) {
    return "You’re out of credits. Top up to keep checking claims.";
  }
  if (message.includes("used this month's allowance") || message.includes("truthguard_monthly_limit_reached")) {
    return "You’ve used this month’s plan allowance. Top up credits to keep checking claims.";
  }
  if (message.includes("truthguard_claim_required") || message.includes("claim_required")) {
    return "Add a claim first, then we’ll check it against current evidence.";
  }
  return fallback;
}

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

function TruthGuardPage() {
  const { user } = useAuth();
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [claim, setClaim] = useState("");
  const [checking, setChecking] = useState(false);
  const [deep, setDeep] = useState(false);
  const [deepMultiplier, setDeepMultiplier] = useState(3);
  const [searchRate, setSearchRate] = useState<number | null>(null);
  const [lastCharge, setLastCharge] = useState<{ credits: number; covered: boolean; sites: number } | null>(null);
  const { openUpgrade, refresh } = useCredits();

  const legacyPlan = entitlement?.active && entitlement.planId !== "free" ? entitlement : null;

  const token = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    return current ? current.getIdToken() : null;
  }, []);

  const load = useCallback(async () => {
    const idToken = await token();
    try {
      const data = await getSolutionHome({
        data: { productId: "truthguard", ...(idToken ? { idToken } : {}) },
      });
      setEntitlement((data as Home).entitlement ?? null);
      setChecks(((data as Home).checks ?? []) as Check[]);
    } catch {
      toast.error("TruthGuard couldn’t load your recent checks. Please try again.");
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, user]);

  useEffect(() => {
    void getConsumerModePricing({ data: { feature: "truth_guard" } })
      .then((pricing) => {
        setDeepMultiplier(pricing.multipliers.deep ?? 3);
        setSearchRate(pricing.searchCreditsPerSite);
      })
      .catch(() => undefined);
  }, []);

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
          toast.success("Your TruthGuard AI payment is confirmed.");
          await load();
        } else {
          toast.error("That payment did not complete.");
        }
      } catch (error) {
        toast.error(friendlyTruthGuardError(error, "We couldn’t confirm that payment yet. Please refresh in a moment."));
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
      const result = await runTruthCheck({ data: { idToken, claim: claim.trim(), deep } });
      setEntitlement(result.entitlement);
      setLastCharge({ credits: result.billing.creditsCharged, covered: result.billing.legacyCovered, sites: result.billing.uniqueSites });
      void refresh();
      setChecks((prev) => [result.check, ...prev]);
      setClaim("");
    } catch (error) {
      const friendly = friendlyTruthGuardError(error, "We couldn’t complete that check right now. Please try again shortly.");
      toast.error(friendly);
      if (friendly.includes("Top up")) openUpgrade();
    } finally {
      setChecking(false);
    }
  };

  return (
    <Layout>
      <PageHeader
        eyebrow="TruthGuard AI"
        title="Know what is true, in seconds"
        description={PRODUCT.description}
      />
      <div className="mx-auto w-full max-w-6xl px-4 pb-3">
        <FeatureCreditBar featureName="TruthGuard" />
      </div>
      <Section className="pt-0">
        <div className="bq-premium-workspace relative isolate mx-auto max-w-6xl overflow-hidden rounded-[2rem] border border-cyan-300/20 bg-slate-950 px-6 py-8 shadow-[0_24px_90px_-45px_rgba(34,211,238,0.55)] sm:px-10 sm:py-11">
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 -z-10 size-80 rounded-full bg-cyan-400/20 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 left-1/3 -z-10 size-80 rounded-full bg-violet-500/20 blur-3xl" />
          <div className="grid gap-8 md:grid-cols-[1.2fr_0.8fr] md:items-center">
            <div>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-200/20 bg-cyan-100/10 px-3 py-1 text-xs font-semibold text-cyan-100">
                <ShieldCheck className="size-4" /> Live evidence · clear sources · calmer decisions
              </div>
              <h2 className="max-w-2xl text-3xl font-bold tracking-tight text-white sm:text-4xl">Pause the scroll. Check the evidence.</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">Turn a headline, forwarded message or viral claim into an evidence-led answer with confidence, context and links you can open.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={() => document.getElementById("truthguard-check")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="bg-cyan-300 text-slate-950 hover:bg-cyan-200">
                  <Sparkles className="mr-2 size-4" /> Check a claim
                </Button>
                <div className="inline-flex items-center rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-200">
                  {legacyPlan ? `${legacyPlan.planName} · covered until it ends` : "Pay only for what you check · shared credits"}
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur">
              <PlanWorkspaceHero workspace="truthguard" planName={legacyPlan?.planName ?? "Shared credits"} planStatus={legacyPlan ? "Active" : user ? "Credits" : undefined} />
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {["Live sources", "Plain-English", "Confidence"].map((label) => <div key={label} className="rounded-xl bg-white/[0.06] px-2 py-3 text-[11px] font-medium text-slate-200 sm:text-xs">{label}</div>)}
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section className="pt-0">
        <div id="truthguard-check" className="mx-auto max-w-3xl scroll-mt-24 rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-6">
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <button
                type="button"
                onClick={() => setDeep((value) => !value)}
                aria-pressed={deep}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${deep ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/60 text-muted-foreground"}`}
                title="Deep Evidence Sweep reads more sources and reasons more carefully."
              >
                Deep Evidence Sweep {deep ? "on" : "off"} · {deep ? `${formatMultiplier(deepMultiplier)} token rate` : "standard rate"}
              </button>
              <p className="text-xs text-muted-foreground">
                {legacyPlan
                  ? legacyPlan.checksPerMonth < 0
                    ? `${legacyPlan.planName} · covered by your plan`
                    : `${legacyPlan.planName} · ${legacyPlan.remaining} of ${legacyPlan.checksPerMonth} plan checks left`
                  : `Billed from credits: AI tokens${searchRate !== null ? ` + ${searchRate} per unique source site` : " + sources read"}.`}
              </p>
              {user && !legacyPlan && (
                <Button size="sm" variant="outline" onClick={() => openUpgrade()}>
                  <Coins className="mr-1.5 size-3.5" /> Top up
                </Button>
              )}
            </div>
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
          {lastCharge && (
            <p className="mt-3 text-xs text-muted-foreground">
              {lastCharge.covered
                ? "Last check was covered by your TruthGuard plan."
                : `Last check used ${lastCharge.credits.toLocaleString(undefined, { maximumFractionDigits: 4 })} credits (${lastCharge.sites} source site${lastCharge.sites === 1 ? "" : "s"}).`}
            </p>
          )}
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

      <Section className="pt-0">
        <p className="mx-auto max-w-3xl text-center text-xs text-muted-foreground">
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
