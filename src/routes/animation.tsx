import { lazy, Suspense } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { PublicGate } from "@/components/PublicGate";
import { PublicOverview } from "@/components/PublicOverview";
import { canonical, publicPageMeta } from "@/lib/seo";
import { Shimmer } from "@/components/ai-elements/shimmer";

// The Studio component will be heavy, so we lazy load it.
const AnimationWorkbench = lazy(() =>
  import("@/components/animation/AnimationWorkbench").then((m) => ({ default: m.AnimationWorkbench })),
);

export const Route = createFileRoute("/animation")({
  head: () => ({
    meta: publicPageMeta({
      title: "Animation Studio — Create Original Cartoons | BQ Sqwad AI",
      description:
        "Storyboard and produce original 3D cartoons in the Landly world with BQ Sqwad AI Animation Studio.",
      path: "/animation",
    }),
    links: [canonical("/animation")],
  }),
  component: AnimationPage,
});

function AnimationPage() {
  return (
    <Layout>
      <PublicGate
        fallback={
          <PublicOverview
            eyebrow="Animation Studio"
            title="Produce original cartoons"
            description="Create original animated stories featuring Star, Ella, EP, Goodshina and Ziking in the world of Landly."
            items={[
              { h: "Storyboard Engine", p: "Turn a story prompt into a professional, structured scene-by-scene storyboard." },
              { h: "Official Universe", p: "Direct Star, Ella and the team using original characters and Landly locations." },
              { h: "Professional Control", p: "Fine-tune dialogue, expressions, movement and camera for every scene." },
              { h: "Secure Production", p: "Render high-quality 3D animations directly from your storyboard." },
            ]}
            note="Animation production is currently in experimental preview for administrators. Credits are charged per generated second."
            primary={{ to: "/", label: "Back to Home" }}
          />
        }
      >
        <Section className="pb-0">
          <PageHeader
            eyebrow="Animation Studio"
            title="Landly Universe"
            description="Produce original 3D animations. Use the Storyboard Engine to plan your mission, then render the final cartoon."
          />
        </Section>
        <div className="mx-auto w-full max-w-7xl px-4 py-8">
          <Suspense fallback={<div className="h-[600px] w-full rounded-2xl bg-card/50 flex items-center justify-center"><Shimmer className="opacity-20">Loading Animation Studio...</Shimmer></div>}>
            <AnimationWorkbench />
          </Suspense>
        </div>
      </PublicGate>
    </Layout>
  );
}
