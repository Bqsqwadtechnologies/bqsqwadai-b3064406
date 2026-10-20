import { useEffect } from "react";
import { Spinner } from "@/components/ui/spinner";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Cake, Coins, Crown, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Layout } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { Section } from "@/components/sections/Section";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/lib/auth-context";
import { formatAiAge } from "@/lib/ai-birthday";
import { features } from "@/lib/site-data";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Dashboard — BQ Sqwad AI" },
      {
        name: "description",
        content: "Your BQ Sqwad AI dashboard: chat, voice, memory and daily planning.",
      },
      { property: "og:title", content: "Dashboard — BQ Sqwad AI" },
      { property: "og:description", content: "Your AI command center." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ to: "/chat", replace: true });
  }, [navigate]);

  return (
    <Layout bare>
      <RequireAuth>
        <div className="flex h-dvh items-center justify-center">
          <Spinner className="size-8 animate-pulse text-neon/40" />
        </div>
      </RequireAuth>
    </Layout>
  );
}

function DashboardContent() {
  const { profile } = useAuth();
  const created = profile?.createdAt ? new Date(profile.createdAt) : new Date();
  const aiAge = formatAiAge(Number.isNaN(created.getTime()) ? new Date() : created);
  const firstName = profile?.fullName?.split(" ")[0];

  const stats = [
    { label: "AI age", value: aiAge, icon: Cake },
    { label: "AI credits", value: String(profile?.credits ?? 0), icon: Coins },
    { label: "Plan", value: profile?.subscriptionPlan ?? "free", icon: Crown },
    { label: "Memory", value: profile?.memoryEnabled ? "On" : "Off", icon: MessageSquare },
  ];

  return (
    <>
      <Section className="py-12 sm:py-16">
        <div className="panel flex flex-col items-center gap-6 p-8 text-center sm:flex-row sm:p-10 sm:text-left">
          <LogoMark size="md" className="animate-float" />
          <div className="flex-1">
            <h1 className="text-2xl font-bold sm:text-3xl">
              Good to see you again{firstName ? `, ${firstName}` : ""}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your AI is <span className="text-neon">{aiAge}</span> today. Ask it anything.
            </p>
          </div>
          <Button asChild variant="hero" size="xl">
            <Link to="/chat">New chat</Link>
          </Button>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map(({ label, value, icon: Icon }) => (
            <div key={label} className="panel p-6">
              <Icon className="mb-3 size-5 text-neon" />
              <p className="font-display text-2xl font-bold capitalize">{value}</p>
              <p className="mt-1 text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-14 mb-6 text-lg font-semibold">Quick actions</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.slice(0, 8).map(({ icon: Icon, title }) => (
            <Link key={title} to="/chat" className="panel block p-5 text-left">
              <Icon className="mb-3 size-5 text-neon" />
              <span className="text-sm font-medium">{title}</span>
            </Link>
          ))}
        </div>

        <div className="mt-10 text-center">
          <Button asChild variant="neon" size="lg">
            <Link to="/profile">Open profile</Link>
          </Button>
        </div>
      </Section>
    </>
  );
}
