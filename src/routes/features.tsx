import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { FeatureGrid } from "@/components/sections/FeatureGrid";
import { features, premiumFeatures } from "@/lib/site-data";

export const Route = createFileRoute("/features")({
  head: () => ({
    meta: [
      { title: "BQ Sqwad AI Features — AI Chat, Voice, Memory & Vision" },
      {
        name: "description",
        content:
          "Every BQ Sqwad AI capability in one place: AI chat, voice conversations, permission-based memory, live camera vision, translation, coding help and creative generation.",
      },
      { property: "og:title", content: "BQ Sqwad AI Features — AI Chat, Voice, Memory & Vision" },
      { property: "og:description", content: "Every capability of your personal AI companion." },
      { property: "og:url", content: "https://bqsqwadai.com/features" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/features" }],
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
