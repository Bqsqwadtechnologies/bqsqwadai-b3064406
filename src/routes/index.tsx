import { createFileRoute, Link } from "@tanstack/react-router";
import { Cake, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { SignupCta } from "@/components/SignupCta";
import { Layout } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { Section } from "@/components/sections/Section";
import { FeatureGrid } from "@/components/sections/FeatureGrid";
import { PricingGrid } from "@/components/sections/PricingGrid";
import { faqs, features, premiumFeatures, whyChoose } from "@/lib/site-data";
import heroBg from "@/assets/hero-bg.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BQ Sqwad AI — The AI that grows with you" },
      {
        name: "description",
        content:
          "An intelligent personal AI assistant for chat, voice, memory, creativity and daily planning. Private by design, personalized by permission.",
      },
      { property: "og:title", content: "BQ Sqwad AI — The AI that grows with you" },
      {
        property: "og:description",
        content:
          "An intelligent personal AI assistant for chat, voice, memory, creativity and daily planning. Private by design, personalized by permission.",
      },
    ],
    links: [{ rel: "preload", as: "image", href: heroBg, fetchpriority: "high" }],
    scripts: [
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
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Service",
          name: "BQ Sqwad AI assistant",
          serviceType: "AI personal assistant",
          description:
            "AI chat, voice conversations, live camera assistance, long-term memory, translation and creative generation in one personal assistant.",
          provider: { "@type": "Organization", name: "BQ Sqwad AI", url: "https://bqsqwadai.com" },
          url: "https://bqsqwadai.com/pricing",
          offers: [
            {
              "@type": "Offer",
              name: "Free",
              description: "Core AI chat, voice replies and AI Birthday at no cost.",
            },
            {
              "@type": "Offer",
              name: "Premium",
              description:
                "Credit-powered live camera, advanced memory, translation and creative generation.",
            },
            {
              "@type": "Offer",
              name: "Business",
              description:
                "Trainable business assistant with widget and channel deployment, inbox and lead tools.",
            },
          ],
        }),
      },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <Layout>
      <section className="relative overflow-hidden">
        <img
          src={heroBg}
          alt=""
          aria-hidden="true"
          width={1920}
          height={1088}
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--background)_55%,transparent),var(--background))]" />
        <div className="relative mx-auto max-w-4xl px-4 py-24 text-center sm:px-6 sm:py-32">
          <LogoMark size="lg" className="animate-float mx-auto" />
          <h1 className="animate-rise mt-8 text-4xl font-bold sm:text-6xl md:text-7xl">
            BQ <span className="text-gradient">Sqwad AI</span>
            <span className="mt-3 block text-2xl font-semibold sm:text-3xl md:text-4xl">
              The AI that grows with you
            </span>
          </h1>
          <p className="animate-rise mt-4 text-lg text-silver sm:text-2xl">
            Your personal AI for chat, voice, memory and creativity.
          </p>
          <p className="animate-rise mx-auto mt-6 max-w-2xl text-sm text-muted-foreground sm:text-base">
            BQ Sqwad AI is an intelligent personal AI assistant that helps people learn, create,
            communicate, organize their lives, and become more productive. It provides personalized
            assistance while respecting user privacy and permissions.
          </p>
          <div className="animate-rise mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild variant="hero" size="xl" className="w-full sm:w-auto">
              <Link to="/chat">Start Chatting</Link>
            </Button>
            <Button asChild variant="neon" size="xl" className="w-full sm:w-auto">
              <Link to="/about">Discover how BQ Sqwad AI works</Link>
            </Button>
            <SignupCta variant="silver" size="xl" className="w-full sm:w-auto" />
          </div>
        </div>
      </section>

      <Section id="about" eyebrow="About" title="A trusted AI companion">
        <div className="panel mx-auto max-w-3xl p-8 text-center sm:p-12">
          <Sparkles className="mx-auto mb-5 size-6 text-neon" />
          <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
            BQ Sqwad AI is designed to become a trusted AI companion. With user permission, it can
            remember useful information, assist with everyday tasks, answer questions, support
            creativity, and provide intelligent conversations.
          </p>
        </div>
      </Section>

      <Section
        id="features"
        eyebrow="Features"
        title="Everything your AI can do"
        description="Fourteen capabilities working together in one elegant, fast assistant."
      >
        <FeatureGrid items={features} />
      </Section>

      <Section id="birthday" eyebrow="AI Birthday" title="Your AI has a birthday">
        <div className="panel mx-auto max-w-3xl p-8 sm:p-12">
          <Cake className="mb-5 size-7 text-neon" />
          <p className="text-base text-muted-foreground sm:text-lg">
            Each AI account has its own birthday. The AI begins counting its age from the day the
            user creates the account.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {["I'm 1 day old.", "I'm 30 days old.", "I'm 1 year old."].map((line) => (
              <div
                key={line}
                className="rounded-2xl border border-neon/30 bg-neon/5 px-4 py-5 text-center text-sm text-silver"
              >
                {line}
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section
        id="premium"
        eyebrow="Premium"
        title="Premium Features"
        description="Unlock the deepest, fastest and most capable version of your AI."
      >
        <FeatureGrid items={premiumFeatures} />
      </Section>

      <Section id="pricing" eyebrow="Pricing" title="Simple, transparent plans">
        <PricingGrid />
      </Section>

      <Section
        id="why"
        eyebrow="Why BQ Sqwad AI"
        title="Why Choose BQ Sqwad AI"
        description="Privacy, intelligence, speed and personalization — built into every conversation."
      >
        <FeatureGrid items={whyChoose} />
      </Section>

      <Section id="faq" eyebrow="FAQ" title="Frequently asked questions">
        <Accordion type="single" collapsible className="mx-auto max-w-3xl">
          {faqs.map((f) => (
            <AccordionItem key={f.q} value={f.q} className="border-border/60">
              <AccordionTrigger className="text-left text-sm sm:text-base">{f.q}</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Section>

      <Section className="pt-0">
        <div className="panel relative overflow-hidden p-10 text-center sm:p-16">
          <LogoMark size="md" className="mx-auto" />
          <h2 className="mt-6 text-2xl font-bold sm:text-4xl">Meet your AI today</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">
            Create a free account and start its very first day.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild variant="hero" size="xl">
              <Link to="/chat">Start Chatting</Link>
            </Button>
            <SignupCta variant="neon" size="xl" />
          </div>
        </div>
      </Section>
    </Layout>
  );
}
