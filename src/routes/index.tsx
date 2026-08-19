import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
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
import { canonical, publicPageMeta, SITE_URL } from "@/lib/seo";
import heroBg from "@/assets/hero-bg.jpg";

const TITLE = "BQ Sqwad AI — The Ultimate Next-Gen AI Platform";
const DESCRIPTION =
  "BQ Sqwad AI — the AI that grows with you. A unified AI operating environment for chat, vision, agents, research, and creative animation.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: publicPageMeta({
      title: TITLE,
      path: "/",
    }),
    links: [
      canonical("/"),
      { rel: "preload", as: "image", href: heroBg, fetchPriority: "high" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebPage",
          "@id": `${SITE_URL}/#webpage`,
          url: `${SITE_URL}/`,
          name: TITLE,
          description: DESCRIPTION,
          isPartOf: { "@id": `${SITE_URL}/#website` },
          about: { "@id": `${SITE_URL}/#organization` },
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "BQ Sqwad AI",
          url: "https://bqsqwadai.com/",
          applicationCategory: "BusinessApplication",
          applicationSubCategory: "Personal AI assistant",
          operatingSystem: "Web",
          description:
            "BQ Sqwad AI is a personal AI assistant offering AI chat, voice conversations, an AI companion, an AI agent, AI video generation and creative tools.",
          publisher: { "@type": "Organization", name: "BQ Sqwad AI", url: "https://bqsqwadai.com" },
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
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  // Signed-in users land straight in chat — no dashboard, no landing detour.
  useEffect(() => {
    if (!loading && user) {
      void navigate({ to: "/chat", replace: true });
    }
  }, [loading, user, navigate]);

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
            Meet BQ <span className="text-gradient">Sqwad AI</span>
            <span className="mt-3 block text-2xl font-semibold sm:text-3xl md:text-4xl">
              Your intelligent personal AI assistant
            </span>
          </h1>
          <p className="animate-rise mt-4 text-lg text-silver sm:text-2xl">
            A personal AI assistant for chat, voice, memory, creativity and everyday tasks.
          </p>
          <p className="animate-rise mx-auto mt-6 max-w-2xl text-sm text-muted-foreground sm:text-base">
            BQ Sqwad AI is an intelligent AI platform that helps people learn, create, communicate,
            organize their lives and become more productive. It brings AI chat, an AI agent that can
            take useful actions, AI video generation and creative AI tools together in one place —
            with personalization that only happens when you allow it.
          </p>
          <div className="animate-rise mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild variant="hero" size="xl" className="w-full sm:w-auto">
              <Link to="/chat">Start Chatting</Link>
            </Button>
            <Button asChild variant="neon" size="xl" className="w-full sm:w-auto">
              <Link to="/about">Learn About BQ Sqwad AI</Link>
            </Button>
            <SignupCta variant="silver" size="xl" className="w-full sm:w-auto" />
          </div>
        </div>
      </section>

      <Section id="what-is" eyebrow="Overview" title="What is BQ Sqwad AI?">
        <div className="mx-auto max-w-3xl space-y-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
          <p>
            BQ Sqwad AI is a personal AI assistant platform for everyday life and work. It brings AI
            chat, voice conversations, an AI companion, creative generation and practical device help
            together under one account, so you can ask a question, talk it through out loud, create
            something, or get a task done without switching tools.
          </p>
          <p>
            It is built for students, professionals, creators, business owners and anyone who wants a
            capable AI assistant that keeps context. Personalization only happens with your
            permission — memory is something you turn on, review and clear.
          </p>
        </div>
        <div className="mx-auto mt-8 grid max-w-4xl gap-4 sm:grid-cols-2">
          {[
            {
              h: "AI chat",
              p: "Ask questions, write, plan, translate, study and code with an AI chat assistant that keeps the thread of a conversation.",
            },
            {
              h: "AI voice assistant",
              p: "Speak naturally and hear replies read aloud, with dictation you can edit before sending.",
            },
            {
              h: "AI companion",
              p: "A separate companion space for warmer, ongoing conversation, with its own plan.",
            },
            {
              h: "AI Studio creativity",
              p: "Generate and edit images, music and video from the AI Studio using your credit balance.",
            },
            {
              h: "Memory and productivity",
              p: "With permission, BQ Sqwad AI remembers useful details so plans, notes and follow-ups carry over.",
            },
            {
              h: "Device assistance",
              p: "On supported devices the assistant can help with actions like the torch, calls, messages, maps and opening apps — always with confirmation.",
            },
          ].map((c) => (
            <div key={c.h} className="panel p-6 text-left">
              <h3 className="text-base font-semibold">{c.h}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{c.p}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link to="/ai-assistant" className="text-neon hover:underline">
            Learn how the AI assistant works
          </Link>{" "}
          ·{" "}
          <Link to="/features" className="text-neon hover:underline">
            View BQ Sqwad AI features
          </Link>{" "}
          ·{" "}
          <Link to="/products" className="text-neon hover:underline">
            Explore the BQ Sqwad AI product hub
          </Link>{" "}
          ·{" "}
          <Link to="/pricing" className="text-neon hover:underline">
            Compare BQ Sqwad AI plans
          </Link>
        </p>
      </Section>

      <Section id="about" eyebrow="Privacy" title="Privacy and personalization">
        <div className="panel mx-auto max-w-3xl p-8 text-center sm:p-12">
          <Sparkles className="mx-auto mb-5 size-6 text-neon" />
          <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
            BQ Sqwad AI is designed to become a trusted AI companion. With user permission, it can
            remember useful information, assist with everyday tasks, answer questions, support
            creativity, and provide intelligent conversations.
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            Read the{" "}
            <Link to="/privacy-policy" className="text-neon hover:underline">
              BQ Sqwad AI privacy policy
            </Link>{" "}
            for how data and permissions are handled.
          </p>
        </div>
      </Section>

      <Section
        id="explore"
        eyebrow="Explore"
        title="What you can do with BQ Sqwad AI"
        description="Advanced AI assistance, an AI agent, creative AI tools and smart productivity — all under one account."
      >
        <div className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-2">
          {[
            {
              to: "/chat" as const,
              h: "Advanced AI Assistance",
              p: "Ask questions, study, write, code and plan with an AI assistant that keeps context across conversations.",
              cta: "Open AI Chat",
            },
            {
              to: "/ai-video-generator" as const,
              h: "AI Video Generator",
              p: "Turn a script or an idea into a short video with presenter, aspect-ratio and quality options.",
              cta: "See the AI Video Generator",
            },
            {
              to: "/products" as const,
              h: "AI Agent & products",
              p: "An AI agent that can use tools, search the web and act on supported device features across five products.",
              cta: "Browse the BQ Sqwad AI product hub",
            },
            {
              to: "/pricing" as const,
              h: "Smart Productivity",
              p: "Start free, then add credits or a plan when voice, vision and creative generation become part of your day.",
              cta: "View BQ Sqwad AI pricing",
            },
          ].map((c) => (
            <div key={c.h} className="panel p-6 text-left">
              <h3 className="text-lg font-semibold">{c.h}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{c.p}</p>
              <Link to={c.to} className="mt-4 inline-block text-sm text-neon hover:underline">
                {c.cta}
              </Link>
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          New here? <Link to="/about" className="text-neon hover:underline">Learn how BQ Sqwad AI works</Link>{" "}
          or <Link to="/contact" className="text-neon hover:underline">contact the BQ Sqwad AI team</Link>.
        </p>
      </Section>

      <Section
        id="features"
        eyebrow="Features"
        title="Everything your AI can do"
        description="A growing collection of AI capabilities working together in one elegant, fast assistant."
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
