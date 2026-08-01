import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { LiveAssistant } from "@/components/assistant/LiveAssistant";

export const Route = createFileRoute("/camera")({
  head: () => ({
    meta: [
      { title: "Live Camera Assistant — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Point your camera, speak naturally and let BQ Sqwad AI describe scenes, read text, identify objects and guide you in real time.",
      },
      { property: "og:title", content: "Live Camera Assistant — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Real-time AI vision and voice: describe, read, identify and navigate hands-free.",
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
        <h1 className="sr-only">Live Camera Assistant</h1>
        <LiveAssistant withCamera />
      </RequireAuth>
    </Layout>
  );
}
