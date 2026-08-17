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
  Coins,
  Handshake,
  Film,
  Gauge,
  GraduationCap,
  LayoutDashboard,
  Search,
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

export const Route = createFileRoute("/admin")({
  beforeLoad: async ({ context }) => {
    // If we're on the client and not on the login page, check if we're authenticated.
    // In a real TanStack Start app, we'd use a pathless layout or middleware.
    // Here we'll rely on the RequireAuth component for UI, but server functions
    // already have authoritative gates.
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
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    keywords: ["users", "online", "stats", "analytics", "revenue", "announcement", "errors"],
    render: () => <AdminOverview />,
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
    keywords: ["models", "providers", "openai", "gateway", "luna", "terra", "sol", "fallback"],
    render: () => <AdminAiProviders />,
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
    keywords: ["business", "workspace", "enterprise", "leads", "quotes", "assistants"],
    render: () => <AdminBusiness />,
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
    keywords: ["roles", "admin", "audit", "log", "permissions", "suspend", "sessions", "passkey", "biometric"],
    render: () => (
      <>
        <AdminSecurity />
        <AdminRoles />
        <AdminAudit />
      </>
    ),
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
    <Layout>
      <RequireAuth requireAdmin>
        <AdminControlCenter />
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
