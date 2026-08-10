import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { RequireAuth } from "@/components/RequireAuth";
import { LazyPanel } from "@/components/LazyPanel";

const StudioWorkbench = lazy(() =>
  import("@/components/studio/StudioWorkbench").then((m) => ({ default: m.StudioWorkbench })),
);

export const Route = createFileRoute("/studio")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "AI Studio — Images, Video, Music & Documents | BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Generate images, short videos, music tracks, PDFs, resumes and Word documents with BQ Sqwad AI Studio. Preview, download and keep a history of every creation.",
      },
      {
        property: "og:title",
        content: "BQ Sqwad AI Studio — Create images, video, music and documents",
      },
      {
        property: "og:description",
        content:
          "One creative studio for AI image, video, music, PDF, resume and document generation — with instant previews and downloads.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudioPage,
});

function StudioPage() {
  return (
    <Layout>
      <RequireAuth>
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
      </RequireAuth>
    </Layout>
  );
}
