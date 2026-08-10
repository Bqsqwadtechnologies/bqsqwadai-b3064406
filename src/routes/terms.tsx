import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "The terms that govern your use of BQ Sqwad AI, including accounts, AI output, credits and subscription renewals.",
      },
      { property: "og:title", content: "Terms of Service — BQ Sqwad AI" },
      { property: "og:description", content: "The terms that govern use of BQ Sqwad AI." },
      { property: "og:url", content: "https://bqsqwadai.com/terms" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/terms" }],
  }),
  component: Terms,
});

const sections = [
  {
    h: "Using the service",
    p: "You must be old enough to form a binding contract in your jurisdiction, and you agree to use BQ Sqwad AI lawfully and respectfully.",
  },
  {
    h: "Your account",
    p: "You are responsible for keeping your credentials secure and for activity that happens under your account.",
  },
  {
    h: "AI output",
    p: "Responses are generated automatically and may be inaccurate. Verify important information before relying on it, especially for legal, medical or financial decisions.",
  },
  {
    h: "Subscriptions",
    p: "Paid plans renew monthly until cancelled. Cancelling stops future charges and access continues until the end of the current billing period.",
  },
  {
    h: "Changes",
    p: "We may update these terms; material changes will be announced in the product or by email before taking effect.",
  },
];

function Terms() {
  return (
    <Layout>
      <PageHeader
        eyebrow="Legal"
        title="Terms of Service"
        description="This page is maintained by BQ Sqwad Technologies and governs your use of BQ Sqwad AI."
      />
      <Section>
        <div className="panel mx-auto max-w-3xl space-y-8 p-8 sm:p-12">
          {sections.map((s) => (
            <div key={s.h}>
              <h2 className="text-base font-semibold">{s.h}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.p}</p>
            </div>
          ))}
        </div>
      </Section>
    </Layout>
  );
}
