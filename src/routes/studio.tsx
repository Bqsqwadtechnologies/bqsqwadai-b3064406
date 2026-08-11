import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { PublicGate } from "@/components/PublicGate";
import { PublicOverview } from "@/components/PublicOverview";
import { LazyPanel } from "@/components/LazyPanel";
import { canonical, publicPageMeta } from "@/lib/seo";

const StudioWorkbench = lazy(() =>
  import("@/components/studio/StudioWorkbench").then((m) => ({ default: m.StudioWorkbench })),
);

export const Route = createFileRoute("/studio")({
  head: () => ({
    meta: publicPageMeta({
      title: "AI Studio — Images, Video, Music & Documents | BQ Sqwad AI",
      description:
        "Generate images, short videos, avatar presenter video, music tracks, PDFs, resumes and Word documents with BQ Sqwad AI Studio.",
      path: "/studio",
    }),
    links: [canonical("/studio")],
  }),
  component: StudioPage,
});

function StudioPage() {
  return (
    <Layout>
      <PublicGate
        fallback={
          <PublicOverview
            eyebrow="AI Studio"
            title="Create images, video, music and documents"
            description="One creative studio for AI image generation, short video, avatar presenter video, original music, PDFs, resumes and Word files."
            items={[
              { h: "AI image generation", p: "Describe what you want and get a downloadable image, at standard, HD or 4K." },
              { h: "AI video generation", p: "Turn a prompt or a script into a short video, billed per second of output." },
              { h: "Avatar presenter video", p: "A presenter speaks your script with a synchronised voice track, in landscape, portrait or square." },
              { h: "Music and documents", p: "Generate original music tracks, plus PDFs, resumes and Word documents you can download." },
            ]}
            note="Studio generation runs on your credit balance. Create a free account to start, then add credits when you need them."
            primary={{ to: "/ai-video-generator", label: "About AI video generation" }}
          />
        }
      >
        <Section className="pb-0">
          <PageHeader
            eyebrow="AI Studio"
            title="Create anything"
            description="Images, short videos, original music, PDFs, resumes and Word files — generated securely on our servers and saved to your history."
          />
        </Section>
        <LazyPanel>
          <StudioWorkbench />
        </LazyPanel>
      </PublicGate>
    </Layout>
  );
}
