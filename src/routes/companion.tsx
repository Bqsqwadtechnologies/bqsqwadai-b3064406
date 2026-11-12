import { createFileRoute, Link } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { PublicOverview } from "@/components/PublicOverview";
import { PersonaChat } from "@/components/chat/PersonaChat";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";
import { useAuth } from "@/lib/auth-context";
import { canonical, publicPageMeta } from "@/lib/seo";
import { useEntitlements } from "@/hooks/useEntitlements";

export const Route = createFileRoute("/companion")({
  head: () => ({
    meta: publicPageMeta({
      title: "AI Companion — Someone to Talk To Any Hour | BQ Sqwad AI",
      description:
        "A warm, always-available AI companion: caring text and voice conversation, an avatar you choose, and memory you fully control.",
      path: "/companion",
    }),
    links: [canonical("/companion")],
  }),
  component: CompanionPage,
});

function CompanionPage() {
  const { user, loading } = useAuth();
  const { entitlements, loading: entitlementsLoading } = useEntitlements();

  if (!loading && !user) {
    return (
      <Layout>
        <PublicOverview
          eyebrow="AI Companion"
          title="An AI companion that is always there"
          description="Caring, judgement-free conversation in text or voice — with safety boundaries and memory you control."
          items={[
            { h: "Text and voice conversation", p: "Type or talk out loud, and hear replies read back naturally." },
            { h: "Memory you control", p: "The companion only remembers what you allow, and you can review or clear it any time." },
            { h: "Choose how it feels", p: "Pick an avatar and voice so the conversation feels like yours." },
            { h: "Safety first", p: "Clear boundaries, with a reminder to contact emergency services in a crisis — it is not a substitute for professional help." },
          ]}
          note="Create a free account to start a conversation. Companion plans are listed on the pricing page."
        />
      </Layout>
    );
  }

  return (
    <Layout bare>
      <h1 className="sr-only">BQ Sqwad AI Companion</h1>
        <PersonaChat
          persona="companion"
          workspaceHero={<PlanWorkspaceHero workspace="companion" planName={entitlements?.companion ?? "Companion"} planFeatures={entitlements?.features.filter((feature) => feature.startsWith("companion.")).map((feature) => feature.replace("companion.", "").replaceAll("_", " ")) ?? []} planStatus={entitlementsLoading ? undefined : entitlements?.companion && entitlements.companion !== "free" ? "Active" : "Free access"} />}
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
    </Layout>
  );
}