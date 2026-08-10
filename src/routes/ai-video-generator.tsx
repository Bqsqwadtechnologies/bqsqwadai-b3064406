import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";

const TITLE = "BQ Sqwad AI Video Generator — Create AI Videos";
const DESCRIPTION =
  "Create short AI videos from a script or an idea with the BQ Sqwad AI Video Generator: presenter videos, landscape, portrait or square formats and Standard to 4K quality, billed per second in credits.";
const URL = "https://bqsqwadai.com/ai-video-generator";

export const Route = createFileRoute("/ai-video-generator")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: URL },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: URL }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "BQ Sqwad AI Video Generator",
          url: URL,
          applicationCategory: "MultimediaApplication",
          operatingSystem: "Web",
          description: DESCRIPTION,
          publisher: { "@type": "Organization", name: "BQ Sqwad AI", url: "https://bqsqwadai.com" },
        }),
      },
    ],
  }),
  component: AiVideoGenerator,
});

const steps = [
  {
    h: "Describe or paste your script",
    p: "Write a short prompt or paste the exact words you want spoken. The BQ AI Agent turns it into a video plan.",
  },
  {
    h: "Choose format and quality",
    p: "Landscape (16:9), portrait (9:16), square (1:1) or a custom size, from Standard up to 4K.",
  },
  {
    h: "Generate in the background",
    p: "Each job gets its own ID. You can leave the app and the status is restored when you come back.",
  },
  {
    h: "Preview and download",
    p: "Watch the finished video in the studio, download it, and keep it in your generation history.",
  },
];

const facts = [
  ["Presenter videos", "Generate a speaking presenter from your script, or a scene from a text prompt."],
  ["Per-second credits", "Video is billed in credits per second of output, and credits are refunded if a job fails."],
  ["Quality tiers", "Standard, 1080p, 2K and 4K — pick the level that matches where the video will be published."],
  ["Works on mobile", "Create and download videos from the installable BQ Sqwad AI app or any modern browser."],
];

function AiVideoGenerator() {
  return (
    <Layout>
      <PageHeader
        eyebrow="AI Video Generator"
        title="BQ Sqwad AI Video Generator"
        description="Turn a script or an idea into a short AI video — powered by the BQ AI Agent inside BQ Sqwad AI Studio."
      />

      <Section title="How the AI Video Generator works">
        <div className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-2">
          {steps.map((s, i) => (
            <div key={s.h} className="panel p-6">
              <span className="text-xs tracking-widest text-neon uppercase">Step {i + 1}</span>
              <h3 className="mt-2 text-lg font-semibold">{s.h}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.p}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="What you get" className="pt-0">
        <div className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-2">
          {facts.map(([h, p]) => (
            <div key={h} className="panel p-6">
              <h3 className="text-base font-semibold">{h}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{p}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Start creating" className="pt-0">
        <div className="panel mx-auto max-w-3xl p-8 text-center sm:p-12">
          <p className="text-sm text-muted-foreground sm:text-base">
            The AI Video Generator lives inside BQ Sqwad AI Studio. Create a free account to try the
            assistant, then add credits when you are ready to render video.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild variant="hero" size="xl">
              <Link to="/studio">Open BQ Sqwad AI Studio</Link>
            </Button>
            <Button asChild variant="neon" size="xl">
              <Link to="/pricing">See credits &amp; pricing</Link>
            </Button>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            Prefer to start with a conversation?{" "}
            <Link to="/chat" className="text-neon hover:underline">
              Chat with BQ Sqwad AI
            </Link>
            .
          </p>
        </div>
      </Section>
    </Layout>
  );
}