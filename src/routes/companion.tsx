import { createFileRoute, Link } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { PersonaChat } from "@/components/chat/PersonaChat";

export const Route = createFileRoute("/companion")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Loneliness AI Companion — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "A warm, always-available AI companion from BQ Sqwad AI: caring text and voice conversation, an avatar you choose, and memory you fully control.",
      },
      { property: "og:title", content: "Loneliness AI Companion — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Someone to talk to, any hour — with safety boundaries and memory you control.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CompanionPage,
});

function CompanionPage() {
  return (
    <Layout bare>
      <RequireAuth>
        <h1 className="sr-only">BQ Sqwad Loneliness AI companion</h1>
        <PersonaChat
          persona="companion"
          title="Your AI companion"
          subtitle="Here to listen, any time of day."
          emptyTitle="Hi, I'm glad you're here"
          emptyDescription="Tell me about your day, or just say hello. I keep our conversation on this device only, and you can switch memory off any time."
          suggestions={[
            "I've had a long day",
            "Keep me company for a bit",
            "Help me feel less anxious tonight",
            "Let's talk about something happy",
          ]}
          placeholder="Say anything — I'm listening…"
          storageKey="bq-companion-chat"
          voice
          toolbar={
            <span className="flex flex-wrap items-center gap-3">
              <Link to="/voice" className="text-neon underline-offset-2 hover:underline">
                Talk out loud (Live Voice)
              </Link>
              <Link to="/camera" className="text-neon underline-offset-2 hover:underline">
                Face-to-face (Live Camera)
              </Link>
              <span>
                If you are in danger or in crisis, please contact local emergency services — I am not
                a substitute for professional help.
              </span>
            </span>
          }
        />
      </RequireAuth>
    </Layout>
  );
}