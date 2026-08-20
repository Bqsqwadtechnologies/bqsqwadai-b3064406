import { lazy, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { LazyPanel } from "@/components/LazyPanel";
import { Button } from "@/components/ui/button";
import { Sparkles, Mic } from "lucide-react";

const LiveAssistant = lazy(() =>
  import("@/components/assistant/LiveAssistant").then((m) => ({ default: m.LiveAssistant })),
);
const VoiceTutor = lazy(() =>
  import("@/components/voice/VoiceTutor").then((m) => ({ default: m.VoiceTutor })),
);

export const Route = createFileRoute("/voice")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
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

type Mode = "classic" | "tutor";

function VoicePage() {
  const [mode, setMode] = useState<Mode>("tutor");

  return (
    <Layout bare>
      <RequireAuth>
        <div className="flex flex-col h-dvh w-full overflow-hidden bg-black">
          <h1 className="sr-only">Live Voice Assistant</h1>
          <div className="mx-auto flex w-full max-w-lg flex-wrap items-center justify-center gap-2 pt-3 z-50">
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1 backdrop-blur-md">
              <Button
                type="button"
                size="sm"
                variant={mode === "tutor" ? "hero" : "ghost"}
                onClick={() => setMode("tutor")}
                className="rounded-full"
              >
                <Sparkles className="mr-1.5 size-3.5" />
                Voice Tutor
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "classic" ? "hero" : "ghost"}
                onClick={() => setMode("classic")}
                className="rounded-full"
              >
                <Mic className="mr-1.5 size-3.5" />
                Classic assistant
              </Button>
            </div>
          </div>
          <div className="flex-1 relative min-h-0">
            <LazyPanel>
              {mode === "tutor" ? <VoiceTutor /> : <LiveAssistant withCamera={false} />}
            </LazyPanel>
          </div>
        </div>
      </RequireAuth>
    </Layout>
  );
}
