import { createFileRoute, Link } from "@tanstack/react-router";
import { Brain, Lock, MessageSquare, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignupCta } from "@/components/SignupCta";
import { Layout, PageHeader } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { Section } from "@/components/sections/Section";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About BQ Sqwad AI — Advanced AI Technology" },
      {
        name: "description",
        content:
          "Learn how BQ Sqwad AI works: an AI platform built around permission-based memory, intelligent conversation and creative AI tools, made by BQ Sqwad Technologies.",
      },
      { property: "og:title", content: "About BQ Sqwad AI — Advanced AI Technology" },
      {
        property: "og:description",
        content: "A trusted AI companion, built on permission and privacy.",
      },
      { property: "og:url", content: "https://bqsqwadai.com/about" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/about" }],
  }),
  component: About,
});

const pillars = [
  {
    icon: Brain,
    title: "Remembers with permission",
    body: "Memory is opt-in, editable and always yours to delete.",
  },
  {
    icon: MessageSquare,
    title: "Intelligent conversation",
    body: "Context-aware answers that stay useful over time.",
  },
  {
    icon: Sparkles,
    title: "Creative partner",
    body: "Writing, ideas, code and design support on demand.",
  },
  {
    icon: Lock,
    title: "Privacy first",
    body: "Encrypted by default. Sensitive capabilities need consent.",
  },
];

function About() {
  return (
    <Layout>
      <PageHeader
        eyebrow="About"
        title="Built to grow with you"
        description="BQ Sqwad AI is designed to become a trusted AI companion. With user permission, it can remember useful information, assist with everyday tasks, answer questions, support creativity, and provide intelligent conversations."
      />
      <Section>
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="panel flex items-center justify-center p-14">
            <LogoMark size="lg" className="animate-float" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {pillars.map(({ icon: Icon, title, body }) => (
              <div key={title} className="panel p-6">
                <Icon className="mb-4 size-5 text-neon" />
                <h3 className="text-sm font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-12 text-center">
          <SignupCta variant="hero" size="xl" />
        </div>
      </Section>
    </Layout>
  );
}
