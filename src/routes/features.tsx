import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { FeatureGrid } from "@/components/sections/FeatureGrid";
import { features, premiumFeatures } from "@/lib/site-data";

export const Route = createFileRoute("/features")({
  head: () => ({
    meta: [
      { title: "Features — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "AI chat, voice conversations, memory, live camera, translation, coding help, reminders, cloud sync and more.",
      },
      { property: "og:title", content: "Features — BQ Sqwad AI" },
      { property: "og:description", content: "Every capability of your personal AI companion." },
    ],
  }),
  component: Features,
});

function Features() {
  return (
    <Layout>
      <PageHeader
        eyebrow="Features"
        title="Everything your AI can do"
        description="One assistant for learning, creating, communicating and organizing your day."
      />
      <Section>
        <FeatureGrid items={features} />
      </Section>
      <Section
        eyebrow="Premium"
        title="Premium Features"
        description="Deeper memory, live vision and priority speed."
        className="pt-0"
      >
        <FeatureGrid items={premiumFeatures} />
      </Section>
    </Layout>
  );
}
