/**
 * BQ Sqwad AI — Admin Control Center.
 *
 * One categorised shell instead of one endless page: a category is chosen (or
 * searched for) and only that category's panels are mounted, so heavy tables and
 * charts are downloaded on demand. Every panel still performs its own
 * server-verified admin calls; this file only organises them.
 */
import { lazy, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Bot,
  Building2,
  Coins,
  FlaskConical,
  CheckCircle2,
  BellRing,
  Clapperboard,
  Handshake,
  Film,
  Gauge,
  GraduationCap,
  LayoutDashboard,
  MessageSquareText,
  Palette,
  Search,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RequireAuth } from "@/components/RequireAuth";
import { LazyPanel } from "@/components/LazyPanel";
import { AdminOverview } from "@/components/admin/AdminOverview";
import { AdminSupportInbox } from "@/components/admin/AdminSupportInbox";
import { AdminPasscodeGate, AdminPasscodeSettings } from "@/components/admin/AdminPasscodeGate";
import { cn } from "@/lib/utils";

// Admin panels (charts, large tables) are code-split so the rest of the app
// never downloads them.
const AdminGenerationPricing = lazy(() =>
  import("@/components/admin/AdminGenerationPricing").then((m) => ({
    default: m.AdminGenerationPricing,
  })),
);
const AdminHeygenVideo = lazy(() =>
  import("@/components/admin/AdminHeygenVideo").then((m) => ({ default: m.AdminHeygenVideo })),
);
const AdminCreditControl = lazy(() =>
  import("@/components/admin/AdminCreditControl").then((m) => ({ default: m.AdminCreditControl })),
);
const AdminCredits = lazy(() =>
  import("@/components/admin/AdminCredits").then((m) => ({ default: m.AdminCredits })),
);
const AdminBusiness = lazy(() =>
  import("@/components/admin/AdminBusiness").then((m) => ({ default: m.AdminBusiness })),
);
const AdminSalesRouting = lazy(() =>
  import("@/components/admin/AdminSalesRouting").then((m) => ({ default: m.AdminSalesRouting })),
);
const AdminRoles = lazy(() =>
  import("@/components/admin/AdminRoles").then((m) => ({ default: m.AdminRoles })),
);
const AdminLearning = lazy(() =>
  import("@/components/admin/AdminLearning").then((m) => ({ default: m.AdminLearning })),
);
const AdminLearningStudio = lazy(() =>
  import("@/components/admin/AdminLearningStudio").then((m) => ({
    default: m.AdminLearningStudio,
  })),
);
const AdminLifeMatters = lazy(() =>
  import("@/components/admin/AdminLifeMatters").then((m) => ({ default: m.AdminLifeMatters })),
);
const AdminVideoProviders = lazy(() =>
  import("@/components/admin/AdminVideoProviders").then((m) => ({
    default: m.AdminVideoProviders,
  })),
);
const AdminAiProviders = lazy(() =>
  import("@/components/admin/AdminAiProviders").then((m) => ({ default: m.AdminAiProviders })),
);
const AdminReferralProgram = lazy(() =>
  import("@/components/admin/AdminReferralProgram").then((m) => ({
    default: m.AdminReferralProgram,
  })),
);
const AdminAudit = lazy(() =>
  import("@/components/admin/AdminAudit").then((m) => ({ default: m.AdminAudit })),
);
const AdminMonitoring = lazy(() =>
  import("@/components/admin/AdminMonitoring").then((m) => ({ default: m.AdminMonitoring })),
);
const AdminIncidents = lazy(() =>
  import("@/components/admin/AdminIncidents").then((m) => ({ default: m.AdminIncidents })),
);
const AdminSecurity = lazy(() =>
  import("@/components/admin/AdminSecurity").then((m) => ({ default: m.AdminSecurity })),
);
const AdminVerification = lazy(() =>
  import("@/components/admin/AdminVerification").then((m) => ({ default: m.AdminVerification })),
);

const AdminBranding = lazy(() =>
  import("@/components/admin/AdminBranding").then((m) => ({ default: m.AdminBranding })),
);
const AdminAppConfig = lazy(() =>
  import("@/components/admin/AdminAppConfig").then((m) => ({ default: m.AdminAppConfig })),
);
const AdminAssistant = lazy(() =>
  import("@/components/admin/AdminAssistant").then((m) => ({ default: m.AdminAssistant })),
);

const AdminAiImprovement = lazy(() =>
  import("@/components/admin/AdminAiImprovement").then((m) => ({ default: m.AdminAiImprovement })),
);

const AdminAiAgentLab = lazy(() =>
  import("@/components/admin/AdminAiAgentLab").then((m) => ({ default: m.AdminAiAgentLab })),
);

const AdminVideoTraining = lazy(() =>
  import("@/components/admin/AdminVideoTraining").then((m) => ({
    default: m.AdminVideoTraining,
  })),
);


const AdminConsentCenter = lazy(() =>
  import("@/components/admin/AdminConsentCenter").then((m) => ({ default: m.AdminConsentCenter })),
);

const AdminLegalCenter = lazy(() =>
  import("@/components/admin/AdminLegalCenter").then((m) => ({ default: m.AdminLegalCenter })),
);

const AdminStudio = lazy(() =>
  import("@/components/admin/AdminStudio").then((m) => ({ default: m.AdminStudio })),
);
const AdminStudioPayg = lazy(() =>
  import("@/components/admin/AdminStudioPayg").then((m) => ({ default: m.AdminStudioPayg })),
);
const AdminAlerts = lazy(() =>
  import("@/components/admin/AdminAlerts").then((m) => ({ default: m.AdminAlerts })),
);
const AdminAuthMedia = lazy(() =>
  import("@/components/admin/AdminAuthMedia").then((m) => ({ default: m.AdminAuthMedia })),
);
const AdminOrganizationPlans = lazy(() =>
  import("@/components/admin/AdminOrganizationPlans").then((m) => ({
    default: m.AdminOrganizationPlans,
  })),
);

const AdminPlanTest = lazy(() =>
  import("@/components/admin/AdminPlanTest").then((m) => ({ default: m.AdminPlanTest })),
);
const AdminTestCenter = lazy(() =>
  import("@/components/admin/AdminTestCenter").then((m) => ({ default: m.AdminTestCenter })),
);

const AdminSupportConsole = lazy(() =>
  import("@/components/admin/AdminSupportConsole").then((m) => ({ default: m.AdminSupportConsole })),
);
const AdminGuidedSupport = lazy(() =>
  import("@/components/admin/AdminGuidedSupport").then((m) => ({ default: m.AdminGuidedSupport })),
);

const AdminTokenPricing = lazy(() =>
  import("@/components/admin/AdminTokenPricing").then((m) => ({ default: m.AdminTokenPricing })),
);

export const Route = createFileRoute("/admin")({
  beforeLoad: async ({ context }) => {
    // Note: Use RequireAuth for route protection in the component.
    // Server functions already perform authoritative admin checks.
  },
  head: () => ({
    meta: [
      { title: "Admin Control Center — BQ Sqwad AI" },
      {
        name: "description",
        content: "Administrator control centre for BQ Sqwad AI users, credits and subscriptions.",
      },
      { property: "og:title", content: "Admin Control Center — BQ Sqwad AI" },
      { property: "og:description", content: "Server-verified administrator control centre." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

/** A category groups panels and carries the words an admin might search for. */
type Category = {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  keywords: string[];
  render: () => React.ReactNode;
};

const CATEGORIES: Category[] = [
  {
    id: "user-support",
    label: "User Support Console",
    icon: ShieldCheck,
    keywords: ["support", "diagnostics", "client errors", "find user", "account help", "credits", "google sign in", "connectors doctor", "reference code"],
    render: () => (
      <>
        <AdminGuidedSupport />
        <AdminSupportConsole />
      </>
    ),
  },
  {
    id: "support-inbox",
    label: "User messages & feedback",
    icon: MessageSquareText,
    keywords: ["feedback", "thumbs up", "thumbs down", "complaints", "contact sales", "contact us", "inbox", "user messages", "support"],
    render: () => <AdminSupportInbox />,
  },
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    keywords: ["users", "online", "stats", "analytics", "revenue", "announcement", "errors"],
    render: () => (
      <>
        <AdminAssistant />
        <AdminOverview />
      </>
    ),
  },
  {
    id: "branding",
    label: "Branding",
    icon: Palette,
    keywords: ["logo", "identity", "visuals", "colors", "favicon", "branding"],
    render: () => <AdminBranding />,
  },
  {
    id: "config",
    label: "App Config",
    icon: Settings,
    keywords: ["name", "description", "features", "settings", "global"],
    render: () => <AdminAppConfig />,
  },
  {
    id: "plan-test",
    label: "Plan Test Mode",
    icon: FlaskConical,
    keywords: ["test mode", "switch plan", "free plan", "deactivate plan", "activate plan", "testing", "bypass", "user plan"],
    render: () => <AdminPlanTest />,
  },
  {
    id: "test-center",
    label: "Test Center",
    icon: CheckCircle2,
    keywords: ["test", "pass", "fail", "checks", "verify", "features", "health"],
    render: () => <AdminTestCenter />,
  },
  {
    id: "monetization",
    label: "Monetization",
    icon: Coins,
    keywords: [
      "credits",
      "credit rates",
      "generation cost",
      "pricing",
      "plans",
      "subscription",
      "grant",
      "reversal",
      "ledger",
      "refund",
    ],
    render: () => (
      <>
        <AdminGenerationPricing />
        <AdminCreditControl />
        <AdminCredits />
      </>
    ),
  },
  {
    id: "video",
    label: "Video",
    icon: Film,
    keywords: ["video", "avatar", "presenter", "render", "providers", "quality", "duration"],
    render: () => (
      <>
        <AdminVideoProviders />
        <AdminHeygenVideo />
      </>
    ),
  },
  {
    id: "animation",
    label: "Animation",
    icon: Sparkles,
    keywords: ["cartoon", "animation", "landly", "characters", "official studio", "20 credits"],
    render: () => <AdminGenerationPricing />,
  },
  {
    id: "ai",
    label: "AI services",
    icon: Bot,
    keywords: ["models", "providers", "openai", "gateway", "luna", "terra", "sol", "fallback", "improvement", "privacy", "agent", "training", "lab", "evaluation", "video training", "long video", "transcription", "upload video"],
    render: () => (
      <>
        <AdminAiProviders />
        <AdminAiImprovement />
        <AdminAiAgentLab />
        <AdminVideoTraining />
      </>
    ),
  },

  {
    id: "content",
    label: "Learning & content",
    icon: GraduationCap,
    keywords: ["learning", "subjects", "lessons", "life matters", "curriculum", "taxonomy"],
    render: () => (
      <>
        <AdminLearning />
        <AdminLearningStudio />
        <AdminLifeMatters />
      </>
    ),
  },
  {
    id: "business",
    label: "Business",
    icon: Users,
    keywords: ["business", "workspace", "enterprise", "leads", "quotes", "assistants", "contact sales inbox", "sales email routing"],
    render: () => (
      <>
        <AdminBusiness />
        <AdminSalesRouting />
      </>
    ),
  },
  {
    id: "referrals",
    label: "Referral program",
    icon: Handshake,
    keywords: [
      "referral",
      "invite",
      "leaderboard",
      "points",
      "tasks",
      "rewards",
      "cash",
      "airtime",
      "tickets",
      "competition",
    ],
    render: () => <AdminReferralProgram />,
  },
  {
    id: "security",
    label: "Security & roles",
    icon: ShieldCheck,
    keywords: ["roles", "admin", "audit", "log", "permissions", "suspend", "sessions", "passkey", "biometric", "security question", "verify", "mfa"],
    render: () => (
      <>
        <AdminSecurity />
        <AdminVerification />
        <AdminPasscodeSettings />
        <AdminRoles />
        <AdminAudit />
      </>
    ),

  },
  {
    id: "privacy",
    label: "Privacy & consent",
    icon: ScrollText,
    keywords: ["privacy", "consent", "policy", "cookies", "gdpr", "opt-in", "opt-out", "terms"],
    render: () => <AdminConsentCenter />,
  },
  {
    id: "legal",
    label: "Legal & privacy pages",
    icon: ScrollText,
    keywords: [
      "legal",
      "privacy policy",
      "terms",
      "terms and conditions",
      "refund",
      "copyright",
      "community guidelines",
      "ai usage",
      "account deletion",
      "sections",
      "version history",
      "publish",
      "last updated",
    ],
    render: () => <AdminLegalCenter />,
  },
  {
    id: "organizations",
    label: "Organization plans",
    icon: Building2,
    keywords: [
      "organization",
      "organisation",
      "org plans",
      "departments",
      "teams",
      "workspaces",
      "member limit",
      "token allowance",
      "enterprise",
    ],
    render: () => <AdminOrganizationPlans />,
  },
  {
    id: "studio",
    label: "Organization AI Studio",
    icon: Building2,
    keywords: ["studio", "church", "live", "youtube", "streaming", "add-ons", "cameras", "channels", "storage"],
    render: () => <AdminStudio />,
  },
  {
    id: "studio-payg",
    label: "Studio pay-as-you-go",
    icon: Coins,
    keywords: ["payg", "pay as you go", "test mode", "balance", "deposit", "deactivate", "plan"],
    render: () => <AdminStudioPayg />,
  },
  {
    id: "alerts",
    label: "Push notifications & alerts",
    icon: BellRing,
    keywords: ["push", "notifications", "alerts", "low balance", "expiry", "daily usage", "sign-in"],
    render: () => <AdminAlerts />,
  },
  {
    id: "auth-media",
    label: "Sign-in screen video",
    icon: Clapperboard,
    keywords: ["video", "sign in", "sign up", "login", "background", "auth"],
    render: () => <AdminAuthMedia />,
  },
  {
    id: "tokens",
    label: "Token & generation costs",
    icon: Coins,
    keywords: [
      "tokens",
      "token pricing",
      "input tokens",
      "output tokens",
      "model rates",
      "generation cost",
      "image cost",
      "video cost",
      "transcription",
      "embeddings",
    ],
    render: () => <AdminTokenPricing />,
  },

  {
    id: "system",
    label: "System health",
    icon: Gauge,
    keywords: ["monitoring", "errors", "uptime", "alerts", "reconciliation", "jobs"],
    render: () => <AdminMonitoring />,
  },
];

function AdminPage() {
  return (
    <Layout bare>
      <RequireAuth requireAdmin>
        <div className="flex min-h-dvh flex-col overflow-y-auto">
          <AdminPasscodeGate>
            <AdminControlCenter />
          </AdminPasscodeGate>
        </div>
      </RequireAuth>
    </Layout>
  );
}

function AdminControlCenter() {
  const [active, setActive] = useState("overview");
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CATEGORIES;
    return CATEGORIES.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || c.keywords.some((k) => k.toLowerCase().includes(q)),
    );
  }, [query]);

  // While searching, show the first matching category so the search itself
  // navigates instead of only filtering the buttons.
  const shown = matches.find((c) => c.id === active) ?? matches[0] ?? CATEGORIES[0]!;

  return (
    <>
      <PageHeader
        eyebrow="Administrator"
        title="Admin Control Center"
        description="Live data. Every action is verified on the server before it runs."
      />
      <Section className="pb-0">
        <div className="panel space-y-4 p-5">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search controls — credits, cartoon rate, roles, learning, monitoring…"
              className="pl-9"
              aria-label="Search admin controls"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {matches.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                size="sm"
                variant={shown.id === id ? "hero" : "silver"}
                onClick={() => setActive(id)}
                className={cn("gap-2")}
              >
                <Icon className="size-4" />
                {label}
              </Button>
            ))}
            {matches.length === 0 && (
              <p className="text-sm text-muted-foreground">No controls match that search.</p>
            )}
          </div>
        </div>
      </Section>

      <LazyPanel>{shown.render()}</LazyPanel>
    </>
  );
}
