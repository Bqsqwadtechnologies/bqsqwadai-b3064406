/**
 * BQ Sqwad AI — Admin Control Center.
 */
import { lazy, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { createFileRoute } from "@tanstack/react-router";
import {
  Bot,
  Building2,
  Coins,
  Database,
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
import { getFirebaseAuth } from "@/lib/firebase";
import { verifyAdminRouteAccess } from "@/lib/admin-route.functions";
import { LazyPanel } from "@/components/LazyPanel";
import { AdminOverview } from "@/components/admin/AdminOverview";
import { AdminSupportInbox } from "@/components/admin/AdminSupportInbox";
import { AdminPasscodeGate, AdminPasscodeSettings } from "@/components/admin/AdminPasscodeGate";
import { cn } from "@/lib/utils";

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
const AdminAiUsage = lazy(() =>
  import("@/components/admin/AdminCredits").then((m) => ({ default: m.AiUsageMetering })),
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
const AdminBroadcast = lazy(() =>
  import("@/components/admin/AdminBroadcast").then((m) => ({ default: m.AdminBroadcast })),
);
const AdminAuthMedia = lazy(() =>
  import("@/components/admin/AdminAuthMedia").then((m) => ({ default: m.AdminAuthMedia })),
);
const AdminOrganizationPlans = lazy(() =>
  import("@/components/admin/AdminOrganizationPlans").then((m) => ({
    default: m.AdminOrganizationPlans,
  })),
);
const AdminTeams = lazy(() =>
  import("@/components/admin/AdminTeams").then((m) => ({ default: m.AdminTeams })),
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
const AdminModeMultipliers = lazy(() =>
  import("@/components/admin/AdminModeMultipliers").then((m) => ({ default: m.AdminModeMultipliers })),
);
const AdminCodronPricing = lazy(() =>
  import("@/components/admin/AdminCodronPricing").then((m) => ({ default: m.AdminCodronPricing })),
);
const BqLiveCreditPricing = lazy(() =>
  import("@/components/admin/BqLiveCreditPricing").then((m) => ({ default: m.BqLiveCreditPricing })),
);
const AdminFileBoxRetention = lazy(() =>
  import("@/components/admin/AdminFileBoxRetention").then((m) => ({ default: m.AdminFileBoxRetention })),
);
const AdminTrainingStorage = lazy(() =>
  import("@/components/admin/AdminTrainingStorage").then((m) => ({ default: m.AdminTrainingStorage })),
);
const AdminMonthlyFeedback = lazy(() =>
  import("@/components/admin/AdminMonthlyFeedback").then((m) => ({ default: m.AdminMonthlyFeedback })),
);
export const Route = createFileRoute("/admin")({
  beforeLoad: async () => {},
  head: () => ({
    meta: [
      { title: "Admin Control Center — BQ Sqwad AI" },
      {
        name: "description",
        content: "Administrator control centre for BQ Sqwad AI users, credits and subscriptions.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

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
    keywords: ["support", "diagnostics", "client errors", "find user"],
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
    keywords: ["feedback", "inbox", "support"],
    render: () => <AdminSupportInbox />,
  },
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    keywords: ["users", "online", "stats", "analytics"],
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
    keywords: ["logo", "branding"],
    render: () => <AdminBranding />,
  },
  {
    id: "config",
    label: "App Config",
    icon: Settings,
    keywords: ["settings", "global"],
    render: () => <AdminAppConfig />,
  },
  {
    id: "plan-test",
    label: "Plan Test Mode",
    icon: FlaskConical,
    keywords: ["test mode", "plan"],
    render: () => <AdminPlanTest />,
  },
  {
    id: "test-center",
    label: "Test Center",
    icon: CheckCircle2,
    keywords: ["test", "health"],
    render: () => <AdminTestCenter />,
  },
  {
    id: "live-credit-pricing",
    label: "BQ Live Credit Pricing",
    icon: Coins,
    keywords: ["credits", "pricing", "tokens", "generation", "models", "features", "billing"],
    render: () => <BqLiveCreditPricing />,
  },
  {
    id: "codron-pricing",
    label: "BQ-Codron workspace pricing",
    icon: Coins,
    keywords: ["codron", "sandbox", "workspace", "coding", "agent", "pricing", "margin"],
    render: () => <AdminCodronPricing />,
  },
  {
    id: "pricing-mode-multipliers",
    label: "Pricing-mode multipliers",
    icon: Coins,
    keywords: ["multiplier", "advanced mode", "deep", "exam", "research", "simulation", "3x", "pricing"],
    render: () => <AdminModeMultipliers />,
  },
  {
    id: "credit-management",
    label: "Credit management & controls",
    icon: ShieldCheck,
    keywords: ["adjust balance", "credit ledger", "test mode", "camera quality", "manual grant"],
    render: () => <AdminCreditControl />,
  },
  {
    id: "ai-usage",
    label: "AI token usage & costs",
    icon: Gauge,
    keywords: ["tokens", "token usage", "provider cost", "API spend", "AI requests", "Android", "website", "metering"],
    render: () => <AdminAiUsage />,
  },
  {
    id: "video",
    label: "Video",
    icon: Film,
    keywords: ["video", "avatar"],
    render: () => (
      <>
        <AdminVideoProviders />
        <AdminHeygenVideo />
      </>
    ),
  },
  {
    id: "ai",
    label: "AI services",
    icon: Bot,
    keywords: ["models", "fallback", "providers"],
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
    keywords: ["learning", "lessons"],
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
    keywords: ["business", "sales"],
    render: () => (
      <>
        <AdminBusiness />
        <AdminSalesRouting />
      </>
    ),
  },
  {
    id: "teams",
    label: "Teams",
    icon: Users,
    keywords: ["teams", "team", "group", "workspace", "username", "white", "members"],
    render: () => <AdminTeams />,
  },
  {
    id: "referrals",
    label: "Referral program",
    icon: Handshake,
    keywords: ["referral", "invite"],
    render: () => <AdminReferralProgram />,
  },
  {
    id: "security",
    label: "Security & roles",
    icon: ShieldCheck,
    keywords: ["roles", "audit", "security"],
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
    keywords: ["privacy", "consent"],
    render: () => <AdminConsentCenter />,
  },
  {
    id: "legal",
    label: "Legal & privacy pages",
    icon: ScrollText,
    keywords: ["legal", "terms", "privacy policy"],
    render: () => <AdminLegalCenter />,
  },
  {
    id: "organizations",
    label: "Organization plans",
    icon: Building2,
    keywords: ["organization", "org plans"],
    render: () => <AdminOrganizationPlans />,
  },
  {
    id: "studio",
    label: "Organization AI Studio",
    icon: Building2,
    keywords: ["studio", "streaming"],
    render: () => <AdminStudio />,
  },
  {
    id: "studio-payg",
    label: "Studio pay-as-you-go",
    icon: Coins,
    keywords: ["payg"],
    render: () => <AdminStudioPayg />,
  },
  {
    id: "alerts",
    label: "Push notifications & alerts",
    icon: BellRing,
    keywords: ["push", "notifications", "broadcast", "announce", "all users"],
    render: () => (
      <>
        <AdminBroadcast />
        <AdminAlerts />
      </>
    ),
  },
  {
    id: "auth-media",
    label: "Sign-in screen video",
    icon: Clapperboard,
    keywords: ["sign in", "login", "video"],
    render: () => <AdminAuthMedia />,
  },
  {
    id: "training-storage",
    label: "Training Storage",
    icon: GraduationCap,
    keywords: ["training", "consent", "adult eligibility", "candidate review", "jsonl"],
    render: () => <AdminTrainingStorage />,
  },
  {
    id: "feedback-campaign",
    label: "Monthly feedback campaign",
    icon: MessageSquareText,
    keywords: ["feedback", "survey", "monthly", "receiver", "campaign"],
    render: () => <AdminMonthlyFeedback />,
  },
  {
    id: "file-retention",
    label: "Storage & retention",
    icon: Database,
    keywords: ["file box", "storage", "retention", "expiry", "expired files"],
    render: () => <AdminFileBoxRetention />,
  },
  {
    id: "system",
    label: "System health",
    icon: Gauge,
    keywords: ["monitoring", "errors"],
    render: () => <AdminMonitoring />,
  },
];

function AdminPage() {
  return (
    <Layout bare>
      <RequireAuth requireAdmin>
        <div className="flex min-h-dvh flex-col overflow-y-auto">
          <AdminPasscodeGate>
            <AdminRouteGate />
          </AdminPasscodeGate>
        </div>
      </RequireAuth>
    </Layout>
  );
}

function AdminRouteGate() {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (user) => {
      if (!user) {
        setAuthorized(false);
        setChecking(false);
        return;
      }
      setChecking(true);
      void user.getIdToken()
        .then((idToken) => verifyAdminRouteAccess({ data: { idToken } }))
        .then(() => setAuthorized(true))
        .catch(() => setAuthorized(false))
        .finally(() => setChecking(false));
    });
    return unsubscribe;
  }, []);

  if (checking) return <div className="mx-auto max-w-xl p-8 text-sm text-muted-foreground">Verifying administrator access…</div>;
  if (!authorized) return <div className="mx-auto max-w-xl p-8"><h2 className="text-lg font-semibold">Admin access could not be verified</h2><p className="mt-2 text-sm text-muted-foreground">Sign in again or contact the platform owner if your role should include administrator access.</p></div>;
  return <AdminControlCenter />;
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
              placeholder="Search controls — teams, credits, broadcast, roles…"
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
