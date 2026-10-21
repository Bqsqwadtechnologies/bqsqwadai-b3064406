/**
 * Organization AI — a first-class workspace for organizations, departments and
 * teams. Signed-out visitors see a public overview; members get the console.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Building2 } from "lucide-react";
import { Layout } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { LazyPanel } from "@/components/LazyPanel";
import { PublicOverview } from "@/components/PublicOverview";
import { OrganizationConsole } from "@/components/organization/OrganizationConsole";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";
import { useAuth } from "@/lib/auth-context";
import { canonical, publicPageMeta } from "@/lib/seo";

export const Route = createFileRoute("/organization")({
  head: () => ({
    meta: publicPageMeta({
      title: "Organization AI — Departments, Teams & Shared Knowledge | BQ Sqwad AI",
      description:
        "Run AI across a whole organization: departments, teams, workspaces, projects, tasks and permission-aware shared knowledge, with an assistant that answers only from what each member is allowed to see.",
      path: "/organization",
    }),
    links: [canonical("/organization")],
  }),
  component: OrganizationPage,
});

function OrganizationPage() {
  const { user, loading } = useAuth();

  if (!loading && !user) {
    return (
      <Layout>
        <PublicOverview
          eyebrow="Organization AI"
          title="AI that understands how your organization is structured"
          description="Organizations, departments, teams, workspaces, projects and shared knowledge — with an assistant that respects who is allowed to see what."
          items={[
            {
              h: "Structure first",
              p: "Organization, departments, teams and workspaces, each with their own members, projects and knowledge.",
            },
            {
              h: "Permission-aware answers",
              p: "The assistant retrieves only the knowledge the person asking is authorized to read.",
            },
            {
              h: "Smart Highlight",
              p: "Important facts taken from your documents are highlighted, and the AI's own reasoning is labelled separately.",
            },
            {
              h: "Real usage reporting",
              p: "Every AI operation records measured token usage and the credits it actually cost.",
            },
          ]}
          note="Organization plans are configured by BQ Sqwad Technologies. Create an account to start, or contact the team."
          primary={{ to: "/contact", label: "Contact sales" }}
        />
      </Layout>
    );
  }

  return (
    <Layout>
      <Section className="pb-0">
        <PlanWorkspaceHero workspace="organization" />
      </Section>
      <Section
        eyebrow="Organization AI"
        title="Your organization, working with AI"
        description="Departments, teams, workspaces, projects, tasks and shared knowledge — with an assistant that answers from what each member is allowed to see."
      >
        <Badge className="gap-1">
          <Building2 className="size-3" /> Organization workspace
        </Badge>
        <Button asChild variant="hero" size="sm" className="ml-3">
          <Link to="/organization/studio">Open Live Studio</Link>
        </Button>
      </Section>

      <Section className="pt-0">
        <LazyPanel>
          <OrganizationConsole />
        </LazyPanel>
      </Section>
    </Layout>
  );
}
