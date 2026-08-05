import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { LazyPanel } from "@/components/LazyPanel";

const LiveAssistant = lazy(() =>
  import("@/components/assistant/LiveAssistant").then((m) => ({ default: m.LiveAssistant })),
);

export const Route = createFileRoute("/voice")({
  head: () => ({
    meta: [
      { title: "Live Voice Assistant — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Talk to BQ Sqwad AI hands-free: continuous listening, natural spoken answers and follow-up questions.",
      },
      { property: "og:title", content: "Live Voice Assistant — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Hands-free conversation with BQ Sqwad AI — speak and it answers out loud.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VoicePage,
});

function VoicePage() {
  return (
    <Layout>
      <RequireAuth>
        <h1 className="sr-only">Live Voice Assistant</h1>
        <LazyPanel>
          <LiveAssistant withCamera={false} />
        </LazyPanel>
      </RequireAuth>
    </Layout>
  );
}
