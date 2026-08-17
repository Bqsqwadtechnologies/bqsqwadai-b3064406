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

const TITLE = "BQ Sqwad AI — Intelligent AI Assistant for Chat, Voice and Daily Tasks";
const DESCRIPTION =
  "How the BQ Sqwad AI assistant works: AI chat, voice conversations, permission-based memory, daily planning, creative generation in AI Studio and device help on supported phones.";
const PATH = "/ai-assistant";

/** Only questions the current implementation genuinely answers. */
export const faqs = [
  {
    q: "What is an AI assistant?",
    a: "An AI assistant is software you talk to in ordinary language. Instead of clicking through menus, you describe what you need — a question answered, a message drafted, a plan organised, a video created — and the assistant works it out and responds.",
  },
  {
    q: "What can BQ Sqwad AI do?",
    a: "BQ Sqwad AI handles text chat, spoken conversation with replies read aloud, live camera assistance, translation, study and writing help, image, music and video generation in AI Studio, and — on supported devices — practical actions such as the torch, calls, messages, maps and opening apps.",
  },
  {
    q: "Does BQ Sqwad AI support voice?",
    a: "Yes. You can dictate a message, review and edit the transcript before sending, or hold a continuous live conversation where the assistant listens, answers out loud and stops immediately when you interrupt.",
  },
  {
    q: "Can BQ Sqwad AI remember information?",
    a: "Memory is opt-in. When you enable it, the assistant keeps useful details so plans, preferences and follow-ups carry across conversations. You can review what it remembers and clear it at any time.",
  },
  {
    q: "Can BQ Sqwad AI control phone features?",
    a: "Only where the device and browser actually allow it, and only after you confirm the action. Torch, location and maps, calls, messages, sharing and opening other apps work through standard device and browser capabilities; anything unsupported on your device is reported honestly instead of being faked.",
  },
  {
    q: "How does BQ Sqwad AI protect privacy?",
    a: "Personalisation happens by permission. Memory, microphone, camera and location are each requested separately and can be declined or switched off, and the privacy policy explains how account data is handled.",
  },
];

const capabilities = [
  {
    h: "How AI chat works",
    p: "Type a question or a task and the reply streams back as it is generated, so you start reading immediately. The assistant keeps the thread of the conversation, so follow-ups like “make that shorter” or “now translate it” work without repeating yourself.",
  },
  {
    h: "How voice works",
    p: "Dictation records what you say, shows the transcript for editing, then sends it. Live voice mode is continuous: it detects when you stop speaking, answers out loud in short conversational replies, and goes quiet the moment you talk over it.",
  },
  {
    h: "How memory works",
    p: "With memory enabled, the assistant stores useful facts you share — your projects, preferences, ongoing plans — and uses them in later conversations. It stays reviewable and erasable, and stays off until you allow it.",
  },
  {
    h: "Productivity and daily planning",
    p: "Draft and rewrite messages, summarise long text, plan a day or a week, break a project into steps, study a topic, translate between languages, and work through code or spreadsheets.",
  },
  {
    h: "Creative work in AI Studio",
    p: "AI Studio generates images, music and short videos from your description. Creative generation is billed from your credit balance, and failed jobs are refunded.",
  },
  {
    h: "Device assistance where supported",
    p: "On supported phones the assistant can switch on the torch, open maps and directions, start a call or message, share content or open another app — each one confirmed by you first.",
  },
];

export const Route = createFileRoute("/ai-assistant")({
  head: () => ({
    meta: publicPageMeta({ title: TITLE, description: DESCRIPTION, path: PATH }),
    links: [canonical(PATH)],
    scripts: [
      breadcrumbScript("AI Assistant", PATH),
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebPage",
          "@id": `${SITE_URL}${PATH}#webpage`,
          url: `${SITE_URL}${PATH}`,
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
  component: AiAssistantPage,
});

function AiAssistantPage() {
  return (
    <Layout>
      <PageHeader
        eyebrow="AI Assistant"
        title="The BQ Sqwad AI intelligent personal AI assistant"
        description="One assistant for chat, voice, memory, daily planning, creative generation and supported device help."
      />

      <Section title="What BQ Sqwad AI is">
        <div className="mx-auto max-w-3xl space-y-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
          <p>
            BQ Sqwad AI is a personal AI assistant you reach through chat or your voice. It answers
            questions, writes and rewrites, plans, translates, studies alongside you, creates images,
            music and short videos, and — where your device supports it — carries out practical
            actions you confirm.
          </p>
          <p>
            It is built for individuals, students, creators, professionals and small businesses who
            want one capable assistant instead of a drawer full of single-purpose tools.
            Personalisation only happens with permission.
          </p>
        </div>
      </Section>

      <Section title="How the assistant works" className="pt-0">
        <div className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-2">
          {capabilities.map((c) => (
            <div key={c.h} className="panel p-6 text-left">
              <h3 className="text-base font-semibold">{c.h}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{c.p}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Privacy and permissions" className="pt-0">
        <div className="panel mx-auto max-w-3xl p-8 sm:p-12">
          <p className="text-base leading-relaxed text-muted-foreground">
            Memory, microphone, camera, location and device actions are separate permissions. Each is
            requested when it is first needed, each can be refused, and refusing one does not stop
            the rest of the assistant from working. Device actions always ask for confirmation before
            they run, and the assistant tells you plainly when something your device does not support
            cannot be done.
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            See the{" "}
            <Link to="/privacy-policy" className="text-neon hover:underline">
              BQ Sqwad AI privacy policy
            </Link>{" "}
            for how account data is handled.
          </p>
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

      <Section title="Getting started" className="pt-0">
        <div className="panel mx-auto max-w-3xl p-8 text-center sm:p-12">
          <p className="text-sm text-muted-foreground sm:text-base">
            Create a free account, start a conversation, and turn on voice, memory or creative tools
            when you need them.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild variant="hero" size="xl">
              <Link to="/chat">Start chatting with BQ Sqwad AI</Link>
            </Button>
            <Button asChild variant="neon" size="xl">
              <Link to="/pricing">Compare BQ Sqwad AI plans</Link>
            </Button>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            <Link to="/features" className="text-neon hover:underline">
              Explore BQ Sqwad AI features
            </Link>{" "}
            ·{" "}
            <Link to="/ai-video-generator" className="text-neon hover:underline">
              Explore AI video creation
            </Link>{" "}
            ·{" "}
            <Link to="/products" className="text-neon hover:underline">
              Browse the BQ Sqwad AI product hub
            </Link>
          </p>
        </div>
      </Section>
    </Layout>
  );
}
