import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { SITE_URL, breadcrumbScript, canonical, publicPageMeta } from "@/lib/seo";

const TITLE = "AI Video Creation from Text — BQ Sqwad AI Video Generator";
const DESCRIPTION =
  "Create short AI videos from text or a script: AI presenter videos with voice, landscape, portrait or square formats, Standard to 4K quality, billed per second in credits.";
const PATH = "/ai-video-generator";
const URL = `${SITE_URL}${PATH}`;

export const faqs = [
  {
    q: "How does AI video creation from text work?",
    a: "You write a prompt or paste the exact script you want spoken. The BQ AI Agent turns it into a video plan, then renders a short video with an AI presenter or a generated scene. Long briefs are condensed into the instructions the renderer needs, and your full prompt is kept with the job.",
  },
  {
    q: "Can BQ Sqwad AI make an AI video generator with voice?",
    a: "Yes. Presenter videos speak your script aloud, so the finished clip has a synchronised voice track rather than silent footage.",
  },
  {
    q: "What formats and lengths are supported?",
    a: "Landscape (16:9), portrait (9:16), square (1:1) or a custom size, at Standard, 1080p, 2K or 4K. Output is short-form — clips suited to ads, promos, social posts and explainers rather than long films.",
  },
  {
    q: "Can I use it for advertising and promotional videos?",
    a: "Yes. Short AI promotional and advertising clips are a common use: paste your offer or product script, pick the aspect ratio for the platform you are posting to, and render.",
  },
  {
    q: "What does AI video creation cost?",
    a: "Video is billed from your credit balance per second of output, with the rate set by the quality tier you choose. If a job fails, the reserved credits are refunded.",
  },
  {
    q: "What are the current limitations?",
    a: "Videos are short, generation takes time rather than being instant, and results vary with how specific your prompt is. The assistant reports the real job status — preparing, generating, done or failed — instead of a fake progress bar.",
  },
];

const useCases = [
  ["AI video creation for businesses", "Turn an offer, product update or announcement into a short presenter clip you can post or send to customers."],
  ["AI video creation for creators", "Draft hooks, intros and short-form posts in portrait format without a camera or studio setup."],
  ["Short AI promotional videos", "Paste an ad script, choose the platform aspect ratio, and render a clip ready for social or paid placement."],
  ["Explainers and internal comms", "Explain a feature, process or policy with a speaking presenter instead of a slide deck."],
];

export const Route = createFileRoute("/ai-video-generator")({
  head: () => ({
    meta: publicPageMeta({ title: TITLE, description: DESCRIPTION, path: PATH }),
    links: [canonical(PATH)],
    scripts: [
      breadcrumbScript("AI Video Generator", PATH),
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Service",
          name: "BQ Sqwad AI video creation",
          serviceType: "AI video generation",
          url: URL,
          description: DESCRIPTION,
          provider: { "@id": `${SITE_URL}/#organization` },
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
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
        title="AI video creation from text with BQ Sqwad AI"
        description="Turn a script or an idea into a short AI video with voice — powered by the BQ AI Agent inside BQ Sqwad AI Studio."
      />

      <Section title="Who uses AI video creation">
        <div className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-2">
          {useCases.map(([h, p]) => (
            <div key={h} className="panel p-6 text-left">
              <h3 className="text-base font-semibold">{h}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{p}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="How AI video creation works" className="pt-0">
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

      <Section title="Frequently asked questions" className="pt-0">
        <Accordion type="single" collapsible className="mx-auto max-w-3xl">
          {faqs.map((f) => (
            <AccordionItem key={f.q} value={f.q} className="border-border/60">
              <AccordionTrigger className="text-left text-sm sm:text-base">{f.q}</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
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
          <p className="mt-3 text-sm text-muted-foreground">
            <Link to="/ai-assistant" className="text-neon hover:underline">
              Learn how the AI assistant works
            </Link>
          </p>
        </div>
      </Section>
    </Layout>
  );
}
