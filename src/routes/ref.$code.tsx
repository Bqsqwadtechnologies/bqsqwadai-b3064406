/**
 * Invite landing page: /ref/<CODE>
 *
 * Stores the code on the device and sends the visitor straight to signup. The
 * code is only converted into a referral once the account exists and the server
 * has verified it (no self-referrals, no duplicates).
 */
import { useEffect } from "react";
import { Spinner } from "@/components/ui/spinner";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { Layout } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { storePendingReferral } from "@/lib/referral-invite";

export const Route = createFileRoute("/ref/$code")({
  head: () => ({
    meta: [
      { title: "You have been invited to BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Join BQ Sqwad AI with an invite: AI chat, live voice, camera vision, video generation, animation and learning in one place.",
      },
      { property: "og:title", content: "You have been invited to BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Create your BQ Sqwad AI account with a referral invite.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: RefLanding,
});

function RefLanding() {
  const { code } = Route.useParams();
  const navigate = useNavigate();

  useEffect(() => {
    storePendingReferral(code);
    void navigate({ to: "/signup", replace: true });
  }, [code, navigate]);

  return (
    <Layout>
      <Section>
        <div className="panel flex flex-col items-center gap-3 p-10 text-center">
          <Spinner className="size-6 animate-pulse text-neon" />
          <h1 className="text-lg font-semibold">Preparing your invite…</h1>
          <p className="text-sm text-muted-foreground">
            Invite code <span className="font-mono text-foreground">{code}</span> saved. Taking you
            to sign up.
          </p>
        </div>
      </Section>
    </Layout>
  );
}
