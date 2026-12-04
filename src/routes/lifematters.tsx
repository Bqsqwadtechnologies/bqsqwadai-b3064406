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
import { confirmSolutionPayment } from "@/lib/solutions.functions";
import { productById } from "@/lib/solutions-catalog";
import { getConsumerModePricing } from "@/lib/pricing-modes.functions";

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

type Home = Awaited<ReturnType<typeof getLifeMattersHome>>;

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
  const [deep, setDeep] = useState(false);
  const [deepMultiplier, setDeepMultiplier] = useState(3);

  useEffect(() => {
    void getConsumerModePricing({ data: { feature: "life_matters" } })
      .then((pricing) => setDeepMultiplier(pricing.multipliers.deep ?? 3))
      .catch(() => undefined);
  }, []);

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
          toast.success("Your Life Mathis payment is confirmed.");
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

  const entitlement = home?.entitlement ?? null;
  const legacyPlan = entitlement?.active && entitlement.planId !== "free" ? entitlement : null;
  const allowance = useMemo(() => {
    if (!user) return "Sign in for your free monthly Life Mathis allowance.";
    if (legacyPlan) return `${legacyPlan.planName} · covered until your plan ends`;
    return "Free monthly allowance, then shared credits";
  }, [user, legacyPlan]);

  const footer = (
    <Section className="pt-0">
      <p className="mx-auto max-w-3xl text-center text-xs text-muted-foreground">
        Life Mathis is guidance for thinking clearly — not medical, legal or crisis care. In an
        emergency, contact local emergency services. Questions?{" "}
        <a href="mailto:hello@bqsqwadai.com" className="text-primary hover:underline">
          hello@bqsqwadai.com
        </a>
      </p>
    </Section>
  );

  // Signed in and the product is live: the full-screen Life Mathis workspace.
  if (user && home && home.enabled !== false) {
    return (
      <Layout bare>
        <h1 className="sr-only">AI Life Mathis</h1>
        <PersonaChat
          persona="lifematters"
          workspaceHero={<PlanWorkspaceHero workspace="lifematters" planName={legacyPlan?.planName ?? "Shared credits"} planStatus={legacyPlan ? "Active" : "Free monthly allowance"} />}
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
                title={`Deep Life Analysis explores consequences, values and long-term outcomes in more depth. Billed at ${deepMultiplier}× the standard token rate.`}
              >
                Deep {deep ? `on · ${deepMultiplier}×` : "off"}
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
              <Button onClick={() => void load()}>Open Life Mathis</Button>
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
      {footer}
    </Layout>
  );
}
