import { createFileRoute, Link } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { PersonaChat } from "@/components/chat/PersonaChat";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";

export const Route = createFileRoute("/frontier")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "BQ Frontier Lab (Experimental) — Research & Innovation" },
      {
        name: "description",
        content:
          "BQ Frontier Lab: sourced research briefs, innovation exploration and unmet-problem discovery, powered by live web search inside BQ Sqwad AI.",
      },
      { property: "og:title", content: "BQ Frontier Lab (Experimental) — Research & Innovation" },
      {
        property: "og:description",
        content: "Research, innovation and unmet problems — one workspace inside BQ Sqwad AI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FrontierPage,
});

function FrontierPage() {
  return (
    <Layout bare>
      <RequireAuth>
        <div className="mx-auto w-full max-w-5xl px-3 pt-3 sm:px-5"><PlanWorkspaceHero workspace="frontier" /></div>
        <h1 className="sr-only">BQ Frontier Lab</h1>
        <PersonaChat
          persona="frontier"
          title="BQ Frontier Lab (Experimental)"
          subtitle="Experimental research workspace — answers may be incomplete."
          emptyTitle="What should we investigate?"
          emptyDescription="Ask for a research brief, a competitive landscape, a feasibility read or the gaps nobody has solved yet. Answers are sourced from live web results wherever possible."
          suggestions={[
            "Research brief: AI tutoring market in Africa",
            "What problems in small-business finance are still unsolved?",
            "Landscape of AI companion apps and their gaps",
            "Feasibility of an offline-first AI teacher",
          ]}
          placeholder="Describe the question, market or problem to explore…"
          storageKey="bq-frontier-chat"
          toolbar={
            <span className="flex flex-wrap items-center gap-3">
              <span className="rounded-full border border-neon/40 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-neon uppercase">
                Experimental
              </span>
              <span>
                Depth scales with your plan — business and organisation-wide research live in{" "}
                <Link to="/business" className="text-neon underline-offset-2 hover:underline">
                  Business
                </Link>
                .
              </span>
            </span>
          }
        />
      </RequireAuth>
    </Layout>
  );
}