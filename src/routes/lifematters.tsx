import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Compass, Loader2, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { PersonaChat } from "@/components/chat/PersonaChat";
import { FeatureCreditBar } from "@/components/credits/FeatureCreditBar";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { getLifeMattersHome, sendLifeMattersFeedback } from "@/lib/lifematters.functions";
import { LIFE_MATTERS_SUGGESTIONS } from "@/lib/lifematters-catalog";
import { confirmSolutionPayment, startSolutionCheckout } from "@/lib/solutions.functions";
import {
  priceFor,
  productById,
  type SolutionPeriod,
  type SolutionPlan,
} from "@/lib/solutions-catalog";

export const Route = createFileRoute("/lifematters")({
  head: () => ({
    meta: [
      { title: "AI Life Mathis — Think clearly about real life | BQ Sqwad AI" },
      {
        name: "description",
        content:
          "AI Life Mathis helps you think through real decisions: relationships, family, career, money, purpose and difficult questions — with structured guidance grounded in a curated wisdom library.",
      },
      { property: "og:title", content: "AI Life Mathis — Think clearly about real life" },
      {
        property: "og:description",
        content:
          "Bring a real situation. Get options, risks, trade-offs and a clear next step from BQ Sqwad AI's AI Life Mathis engine.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bqsqwadai.com/lifematters" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/lifematters" }],
  }),
  component: LifeMattersPage,
});

const PRODUCT = productById("lifematters")!;
const money = (value: number) => (value <= 0 ? "Free" : `$${value.toFixed(2)}`);

type Home = Awaited<ReturnType<typeof getLifeMattersHome>>;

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
        plan.highlight
          ? "border-primary/50 bg-primary/5 shadow-[0_0_40px_-20px_hsl(var(--primary))]"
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
        {current ? "Current plan" : plan.monthly <= 0 ? "Included free" : "Subscribe"}
      </Button>
    </div>
  );
}

function AnswerFeedback({ answer }: { answer: string }) {
  const [sent, setSent] = useState<"" | "helpful" | "not_helpful">("");
  const rate = async (rating: "helpful" | "not_helpful") => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setSent(rating);
    try {
      await sendLifeMattersFeedback({
        data: {
          idToken: await current.getIdToken(),
          rating,
          answer: answer.slice(0, 4000),
          question: "",
        },
      });
    } catch {
      /* feedback is best-effort and never blocks the conversation */
    }
  };
  if (sent) {
    return <p className="text-[11px] text-muted-foreground">Thanks — noted for review.</p>;
  }
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => void rate("helpful")}
        className="rounded-full border border-border/60 p-1.5 text-muted-foreground transition-colors hover:text-foreground"
        aria-label="This answer helped"
      >
        <ThumbsUp className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => void rate("not_helpful")}
        className="rounded-full border border-border/60 p-1.5 text-muted-foreground transition-colors hover:text-foreground"
        aria-label="This answer did not help"
      >
        <ThumbsDown className="size-3.5" />
      </button>
    </div>
  );
}

function LifeMattersPage() {
  const { user } = useAuth();
  const [home, setHome] = useState<Home | null>(null);
  const [period, setPeriod] = useState<SolutionPeriod>("monthly");
  const [busyPlan, setBusyPlan] = useState(false);
  const [deep, setDeep] = useState(false);
  const [showPlans, setShowPlans] = useState(false);

  const token = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    return current ? current.getIdToken() : null;
  }, []);

  const load = useCallback(async () => {
    const idToken = await token();
    const data = await getLifeMattersHome({ data: idToken ? { idToken } : {} });
    setHome(data as Home);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, user]);

  // Returning from Paystack: verify, then activate the Life Mathis plan.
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
          toast.success("Your Life Mathis plan is active.");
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
          productId: "lifematters",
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

  const entitlement = home?.entitlement ?? null;
  const allowance = useMemo(() => {
    if (!entitlement) return "Sign in for your free Life Mathis conversations.";
    if (entitlement.checksPerMonth < 0) return `${entitlement.planName} · unlimited`;
    return `${entitlement.planName} · ${entitlement.remaining} left this month`;
  }, [entitlement]);

  const plansSection = (
    <Section title="Life Mathis plans" className="pt-0">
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
        Life Mathis is guidance for thinking clearly — not medical, legal or crisis care. In an
        emergency, contact local emergency services. Questions?{" "}
        <a href="mailto:hello@bqsqwadai.com" className="text-primary hover:underline">
          hello@bqsqwadai.com
        </a>
      </p>
    </Section>
  );

  // Signed in and the product is live: the full-screen Life Mathis workspace.
  if (user && home && home.enabled !== false && !showPlans) {
    return (
      <Layout bare>
        <h1 className="sr-only">AI Life Mathis</h1>
        <PersonaChat
          persona="lifematters"
          workspaceHero={<PlanWorkspaceHero workspace="lifematters" planName={entitlement?.planName} planStatus={entitlement ? "Active" : user ? "Free access" : undefined} />}
          voice
          title="AI Life Mathis"
          subtitle={allowance}
          emptyTitle="What is really going on?"
          emptyDescription="Describe the situation in your own words. You will get the picture, your options, the risks and trade-offs, and a clear next step."
          suggestions={LIFE_MATTERS_SUGGESTIONS}
          placeholder="Tell me the situation — as much or as little as you want…"
          storageKey="bq-lifematters-chat"
          bodyExtras={{ deep }}
          headerExtra={
            <>
              <button
                type="button"
                onClick={() => setDeep((v) => !v)}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                  deep
                    ? "border-primary/50 bg-primary/10 text-foreground"
                    : "border-border/60 text-muted-foreground"
                }`}
                title="Deep Life Analysis explores consequences, values and long-term outcomes in more depth."
              >
                Deep {deep ? "on" : "off"}
              </button>
              <button
                type="button"
                onClick={() => setShowPlans(true)}
                className="rounded-full border border-border/60 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                Plans
              </button>
            </>
          }
          renderAssistantFooter={(text) => <AnswerFeedback answer={text} />}
        />
      </Layout>
    );
  }

  return (
    <Layout>
      <PageHeader
        eyebrow="AI Life Mathis"
        title="Think clearly about real life"
        description={PRODUCT.description}
      />
      <div className="mx-auto w-full max-w-5xl px-4 pb-2">
        <FeatureCreditBar quotaFeature="lifematters" featureName="Life Mathis" />
      </div>
      <Section className="pt-0">
        <div className="mx-auto max-w-3xl rounded-2xl border border-border/60 bg-card/50 p-5 text-center">
          <div className="flex items-center justify-center gap-2 text-sm font-medium">
            <Compass className="size-4 text-primary" /> {allowance}
          </div>
          {home?.library ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Grounded in {home.library.published} curated entries across {home.library.categories}{" "}
              areas of life.
            </p>
          ) : (
            <p className="mt-2 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading the wisdom library…
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            {user ? (
              <Button onClick={() => setShowPlans(false)}>Open Life Mathis</Button>
            ) : (
              <>
                <Button asChild>
                  <Link to="/signup">Create a free account</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/login">Sign in</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </Section>
      {plansSection}
    </Layout>
  );
}
