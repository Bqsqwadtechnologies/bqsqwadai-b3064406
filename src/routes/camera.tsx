import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { RequireAuth } from "@/components/RequireAuth";
import { LiveCamera } from "@/components/camera/LiveCamera";

export const Route = createFileRoute("/camera")({
  head: () => ({
    meta: [
      { title: "Live Camera Assistant — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Point your camera and let BQ Sqwad AI describe scenes, read text, identify objects and guide you in real time.",
      },
      { property: "og:title", content: "Live Camera Assistant — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Real-time AI vision: describe, read, identify and navigate with your camera.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CameraPage,
});

function CameraPage() {
  return (
    <Layout>
      <RequireAuth>
        <PageHeader
          eyebrow="Live vision"
          title="Live Camera Assistant"
          description="BQ Sqwad AI can see what your camera sees — describe a scene, read a sign, identify an object or guide you safely."
        />
        <Section className="py-10">
          <LiveCamera />
        </Section>
      </RequireAuth>
    </Layout>
  );
}