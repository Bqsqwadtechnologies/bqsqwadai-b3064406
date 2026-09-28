import { createFileRoute, Link } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { FeatureGrid } from "@/components/sections/FeatureGrid";
import { features, premiumFeatures } from "@/lib/site-data";
import { Button } from "@/components/ui/button";
import { canonical, publicPageMeta } from "@/lib/seo";

export const Route = createFileRoute("/features")({
  head: () => ({
    meta: publicPageMeta({
      title: "BQ Sqwad AI Features — AI Chat, Voice, Memory & Vision",
      description:
        "Every BQ Sqwad AI capability in one place: AI chat, voice conversations, permission-based memory, live camera vision, translation, coding help and creative generation.",
      path: "/features",
    }),
    links: [canonical("/features")],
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
      <Section
        eyebrow="Organization AI"
        title="For churches and organizations"
        description="Live church and organization studio: streaming, verses on screen, multi-camera."
        className="pt-0"
      >
        <Button asChild variant="hero">
          <Link to="/organization">Open Organization AI</Link>
        </Button>
      </Section>
    </Layout>
  );
}
