import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";
import { Section } from "@/components/sections/Section";
import { PublicGate } from "@/components/PublicGate";
import { PublicOverview } from "@/components/PublicOverview";
import { LazyPanel } from "@/components/LazyPanel";
import { canonical, publicPageMeta } from "@/lib/seo";

const StudioLive = lazy(() => import("@/components/studio-live/StudioLive").then((m) => ({ default: m.StudioLive })));

export const Route = createFileRoute("/organization_/studio")({
  head: () => ({
    meta: publicPageMeta({
      title: "Organization AI Studio — Live Church Production | BQ Sqwad AI",
      description: "Live church and organization studio: YouTube streaming, Bible verses on screen, saved lower thirds, multi-camera planning and order of service.",
      path: "/organization/studio",
    }),
    links: [canonical("/organization/studio")],
  }),
  component: StudioPage,
});

function StudioPage() {
  return (
    <Layout>
      <PublicGate
        fallback={
          <PublicOverview
            eyebrow="Organization AI Studio"
            title="Live production for churches"
            description="Live church and organization studio: streaming, verses on screen, multi-camera."
            items={[
              { h: "YouTube Live", p: "Connect your channel and create, preview, go live and end services, with live stream health." },
              { h: "Verses on screen", p: "Spoken Bible references appear as real verse text from public-domain translations." },
              { h: "Saved lower thirds", p: "Only the content you save shows, and only when it's mentioned. You approve it or let it show automatically." },
              { h: "Order of service", p: "Plan the program, cameras and media library in one workspace." },
            ]}
            note="The studio is activated per organization by BQ Sqwad Technologies. Sign in to continue."
            primary={{ to: "/organization", label: "Organization AI" }}
          />
        }
      >
        <Section className="py-6">
          <PlanWorkspaceHero workspace="organizationStudio" />
          <LazyPanel>
            <StudioLive />
          </LazyPanel>
        </Section>
      </PublicGate>
    </Layout>
  );
}
