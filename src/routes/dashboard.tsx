import { createFileRoute, Link } from "@tanstack/react-router";
import { 
  Building2, 
  ShieldCheck, 
  Sparkles, 
  BookOpen, 
  ArrowRight, 
  Check, 
  Zap, 
  Database, 
  Bot, 
  Users, 
  Coins, 
  Crown, 
  MessageSquare, 
  Cake 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Layout } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { Section } from "@/components/sections/Section";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/lib/auth-context";
import { formatAiAge } from "@/lib/ai-birthday";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Dashboard — BQ Sqwad AI" },
      {
        name: "description",
        content: "Your BQ Sqwad AI executive command center: Business AI, TruthGuard, and assistants.",
      },
      { property: "og:title", content: "Dashboard — BQ Sqwad AI" },
      { property: "og:description", content: "Your BQ Sqwad AI command center." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  return (
    <Layout>
      <RequireAuth>
        <DashboardContent />
      </RequireAuth>
    </Layout>
  );
}

function DashboardContent() {
  const { profile } = useAuth();
  const created = profile?.createdAt ? new Date(profile.createdAt) : new Date();
  const aiAge = formatAiAge(Number.isNaN(created.getTime()) ? new Date() : created);
  const firstName = profile?.fullName?.split(" ")[0];
  const credits = profile?.credits ?? 0;
  const plan = profile?.subscriptionPlan ?? "free";

  const stats = [
    { label: "Account Plan", value: plan, icon: Crown, highlight: true },
    { label: "AI Credits", value: String(credits), icon: Coins, highlight: false },
    { label: "AI Longevity", value: aiAge, icon: Cake, highlight: false },
    { label: "Memory State", value: profile?.memoryEnabled ? "Active" : "Standard", icon: MessageSquare, highlight: false },
  ];

  return (
    <Section className="py-8 sm:py-12 space-y-10">
      {/* 1. Hero Command Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-card/90 via-card/50 to-primary/5 p-6 sm:p-10 shadow-xl backdrop-blur-md">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-5">
            <LogoMark size="md" className="animate-float shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-primary">
                  BQ SQWAD AI · COMMAND CENTER
                </span>
                <Badge variant="outline" className="border-emerald-500/30 text-emerald-400 gap-1 text-[11px]">
                  <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" /> All Systems Operational
                </Badge>
              </div>
              <h1 className="text-2xl font-bold sm:text-3xl tracking-tight">
                Welcome back{firstName ? `, ${firstName}` : ""}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground max-w-xl">
                Your integrated neural operations console. Deploy trained assistants, conduct deep factual verifications, and orchestrate automated workflows.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="hero" size="lg" className="gap-2">
              <Link to="/business">
                <Building2 className="size-4" /> Open Business AI
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="gap-2">
              <Link to="/truthguard">
                <ShieldCheck className="size-4" /> TruthGuard
              </Link>
            </Button>
            <Button asChild variant="ghost" size="lg" className="gap-2">
              <Link to="/chat">
                <MessageSquare className="size-4" /> AI Chat
              </Link>
            </Button>
          </div>
        </div>

        {/* Quick Operational Metrics */}
        <div className="mt-8 grid gap-4 grid-cols-2 lg:grid-cols-4">
          {stats.map(({ label, value, icon: Icon, highlight }) => (
            <div key={label} className="rounded-2xl border border-border/50 bg-background/50 p-4 backdrop-blur-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs tracking-wider text-muted-foreground uppercase">{label}</span>
                <Icon className={`size-4 ${highlight ? "text-primary" : "text-muted-foreground"}`} />
              </div>
              <p className="font-display text-xl sm:text-2xl font-bold capitalize text-foreground">{value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Plan Expiry & Add-on Assistance Panel */}
      <div className="rounded-3xl border border-primary/40 bg-gradient-to-r from-primary/10 via-card/70 to-card/40 p-6 sm:p-8 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="default" className="text-xs uppercase font-bold tracking-wider">
                Add-on Assistance
              </Badge>
              <h2 className="text-lg font-bold">Plan Capacity & Instant Add-on Upgrades</h2>
            </div>
            <p className="text-sm text-muted-foreground max-w-2xl">
              When your monthly subscription cycle nears renewal or usage approaches quota, instant add-on packages guarantee uninterrupted AI message processing, storage, and channel response SLAs.
            </p>
          </div>
          <Button asChild variant="neon" size="default" className="shrink-0 gap-1.5">
            <Link to="/business" search={{ tab: "addons" }}>
              Explore Add-ons <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-border/60 bg-background/60 p-4 space-y-2">
            <div className="flex items-center gap-2 text-primary">
              <Coins className="size-4" />
              <span className="text-xs font-bold uppercase tracking-wider">+1,000 Extra Credits</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Boost your AI generation budget to keep high-speed customer queries streaming smoothly.
            </p>
            <Button asChild variant="secondary" size="sm" className="w-full text-xs">
              <Link to="/subscribe">Add Credits</Link>
            </Button>
          </div>

          <div className="rounded-2xl border border-border/60 bg-background/60 p-4 space-y-2">
            <div className="flex items-center gap-2 text-primary">
              <Database className="size-4" />
              <span className="text-xs font-bold uppercase tracking-wider">+50 GB Knowledge Vault</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Store larger PDFs, handbooks, and knowledge datasets in your encrypted business vault.
            </p>
            <Button asChild variant="secondary" size="sm" className="w-full text-xs">
              <Link to="/business" search={{ tab: "addons" }}>Expand Vault</Link>
            </Button>
          </div>

          <div className="rounded-2xl border border-border/60 bg-background/60 p-4 space-y-2">
            <div className="flex items-center gap-2 text-primary">
              <Zap className="size-4" />
              <span className="text-xs font-bold uppercase tracking-wider">Priority Channel Boost</span>
            </div>
            <p className="text-xs text-muted-foreground">
              High-throughput webhook delivery and low-latency voice answering for peak customer traffic.
            </p>
            <Button asChild variant="secondary" size="sm" className="w-full text-xs">
              <Link to="/business" search={{ tab: "addons" }}>Boost Channels</Link>
            </Button>
          </div>
        </div>
      </div>

      {/* 3. Core Enterprise Modules */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight">Enterprise Intelligence Modules</h2>
          <span className="text-xs text-muted-foreground">Synchronized across App & Website</span>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Business AI Card */}
          <div className="group rounded-3xl border border-border/60 bg-card/50 p-6 transition-all hover:border-primary/50 hover:shadow-lg flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="rounded-2xl bg-primary/10 p-3 text-primary">
                  <Building2 className="size-6" />
                </div>
                <Badge variant="outline" className="text-xs">Customer Operations</Badge>
              </div>
              <h3 className="text-lg font-bold group-hover:text-primary transition-colors">
                Business AI Workspace
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Deploy domain-trained AI assistants, live multi-channel messaging (WhatsApp, Telegram, Messenger), an encrypted knowledge vault, CRM contact management, and enterprise playbooks.
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
                <li className="flex items-center gap-2"><Check className="size-3.5 text-primary" /> Autonomous Multi-Agent Orchestration</li>
                <li className="flex items-center gap-2"><Check className="size-3.5 text-primary" /> Zero-Dependency Embeddable Web Chat Widget</li>
                <li className="flex items-center gap-2"><Check className="size-3.5 text-primary" /> Realtime Voice & Document Analysis</li>
              </ul>
            </div>
            <div className="mt-6 pt-4 border-t border-border/40 flex items-center justify-between">
              <Button asChild variant="default" size="sm" className="gap-1.5">
                <Link to="/business">
                  Open Business Console <ArrowRight className="size-3.5" />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="text-xs">
                <Link to="/docs/business-ai/integration">View Guide</Link>
              </Button>
            </div>
          </div>

          {/* TruthGuard AI Card */}
          <div className="group rounded-3xl border border-border/60 bg-card/50 p-6 transition-all hover:border-primary/50 hover:shadow-lg flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="rounded-2xl bg-primary/10 p-3 text-primary">
                  <ShieldCheck className="size-6" />
                </div>
                <Badge variant="outline" className="text-xs">Evidence Verification</Badge>
              </div>
              <h3 className="text-lg font-bold group-hover:text-primary transition-colors">
                TruthGuard AI
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Evidence-first verification engine that evaluates claims against authoritative retrieved public sources, audits factual consistency, and returns grounded verdicts.
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
                <li className="flex items-center gap-2"><Check className="size-3.5 text-primary" /> Multi-Source Live Evidence Sweeps</li>
                <li className="flex items-center gap-2"><Check className="size-3.5 text-primary" /> Deep Verification & Source Citations</li>
                <li className="flex items-center gap-2"><Check className="size-3.5 text-primary" /> Immutable Verification History</li>
              </ul>
            </div>
            <div className="mt-6 pt-4 border-t border-border/40 flex items-center justify-between">
              <Button asChild variant="default" size="sm" className="gap-1.5">
                <Link to="/truthguard">
                  Launch TruthGuard <ArrowRight className="size-3.5" />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="text-xs">
                <Link to="/chat">General Verification</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Step-by-Step Integration Guide (Docs Section) */}
      <div className="rounded-3xl border border-border/60 bg-card/40 p-6 sm:p-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <BookOpen className="size-4 text-primary" />
              <span className="text-xs font-bold uppercase tracking-wider text-primary">Integration Architecture</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight">How We Integrate Systems & Automate Workflows</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              A stepwise guide on how we connect our business channels, deploy website chat, structure knowledge, and enforce secure playbooks.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0 gap-1.5">
            <Link to="/docs/business-ai/integration">
              Complete Documentation <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {/* Step 1 */}
          <div className="rounded-2xl border border-border/50 bg-background/50 p-5 space-y-3">
            <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
              1
            </span>
            <h3 className="text-sm font-semibold">Deploy Website Chat</h3>
            <p className="text-xs text-muted-foreground">
              We embed our lightweight script tag before the closing &lt;/body&gt; tag. Our assistants start answering visitors immediately.
            </p>
          </div>

          {/* Step 2 */}
          <div className="rounded-2xl border border-border/50 bg-background/50 p-5 space-y-3">
            <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
              2
            </span>
            <h3 className="text-sm font-semibold">Connect Messaging</h3>
            <p className="text-xs text-muted-foreground">
              We link WhatsApp Cloud API, Telegram bots, and Facebook Messenger into our unified, shared inbox.
            </p>
          </div>

          {/* Step 3 */}
          <div className="rounded-2xl border border-border/50 bg-background/50 p-5 space-y-3">
            <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
              3
            </span>
            <h3 className="text-sm font-semibold">Fine-Tune Knowledge</h3>
            <p className="text-xs text-muted-foreground">
              We ingest company PDFs, policy guides, and FAQs. Our neural training pipeline partitions the context for accurate retrieval.
            </p>
          </div>

          {/* Step 4 */}
          <div className="rounded-2xl border border-border/50 bg-background/50 p-5 space-y-3">
            <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
              4
            </span>
            <h3 className="text-sm font-semibold">Automate Playbooks</h3>
            <p className="text-xs text-muted-foreground">
              We configure lead qualification, appointment booking, and human agent escalation rules to keep operations smooth.
            </p>
          </div>
        </div>
      </div>
    </Section>
  );
}
