import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "How BQ Sqwad AI collects, uses, stores and deletes your data, and how permission-based memory, camera and location features work.",
      },
      { property: "og:title", content: "Privacy Policy — BQ Sqwad AI" },
      { property: "og:description", content: "How we handle your data and permissions." },
      { property: "og:url", content: "https://bqsqwadai.com/privacy" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/privacy" }],
  }),
  component: Privacy,
});

const sections = [
  {
    h: "Information we collect",
    p: "We collect the account details you provide (name and email) and the content of conversations you have with the assistant. Optional capabilities such as memory, camera and location only collect data after you explicitly enable them.",
  },
  {
    h: "How we use information",
    p: "Your information is used to operate the assistant, personalize responses you have asked us to personalize, and improve reliability. We do not sell your personal data.",
  },
  {
    h: "Memory and permissions",
    p: "Memory is opt-in. You can review, edit and delete stored memories at any time from your profile. Revoking a permission stops future collection for that capability.",
  },
  {
    h: "Data retention and deletion",
    p: "You can delete individual conversations or your entire account. Deleted content is removed from active systems and from backups on our standard backup rotation.",
  },
  {
    h: "Contact",
    p: "For privacy requests, contact hello@bqsqwad.ai and we will respond as required by applicable law.",
  },
];

function Privacy() {
  return (
    <Layout>
      <PageHeader
        eyebrow="Legal"
        title="Privacy Policy"
        description="This page is maintained by BQ Sqwad Technologies to explain how BQ Sqwad AI handles your data."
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
