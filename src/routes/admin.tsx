import { lazy, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Loader2,
  Shield,
  Users,
  Wifi,
  Crown,
  Ban,
  Coins,
  Activity,
  AlertTriangle,
  BarChart3,
  DollarSign,
  Megaphone,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RequireAuth } from "@/components/RequireAuth";
import { LazyPanel } from "@/components/LazyPanel";

// Admin panels (charts, large tables) are code-split so the rest of the app
// never downloads them.
const AdminHeygenVideo = lazy(() =>
  import("@/components/admin/AdminHeygenVideo").then((m) => ({
    default: m.AdminHeygenVideo,
  })),
);
const AdminCreditControl = lazy(() =>
  import("@/components/admin/AdminCreditControl").then((m) => ({
    default: m.AdminCreditControl,
  })),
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
const AdminAudit = lazy(() =>
  import("@/components/admin/AdminAudit").then((m) => ({ default: m.AdminAudit })),
);
const AdminMonitoring = lazy(() =>
  import("@/components/admin/AdminMonitoring").then((m) => ({ default: m.AdminMonitoring })),
);
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminCreateAnnouncement,
  adminManageAnnouncement,
  adminUpdateUser,
  getAdminAnalytics,
  getAdminOverview,
} from "@/lib/admin.functions";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin Dashboard — BQ Sqwad AI" },
      {
        name: "description",
        content: "Administrator control centre for BQ Sqwad AI users, credits and subscriptions.",
      },
      { property: "og:title", content: "Admin Dashboard — BQ Sqwad AI" },
      { property: "og:description", content: "Server-verified administrator control centre." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

type Overview = Awaited<ReturnType<typeof getAdminOverview>>;
type Analytics = Awaited<ReturnType<typeof getAdminAnalytics>>;

function AdminPage() {
  return (
    <Layout>
      <RequireAuth requireAdmin>
        <AdminDashboard />
      </RequireAuth>
    </Layout>
  );
}

function AdminDashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const load = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setLoading(true);
    try {
      const idToken = await current.getIdToken();
      const [overview, stats] = await Promise.all([
        getAdminOverview({ data: { idToken } }),
        getAdminAnalytics({ data: { idToken } }).catch(() => null),
      ]);
      setData(overview);
      setAnalytics(stats);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load admin data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const act = async (
    uid: string,
    action: "suspend" | "reactivate" | "makePremium" | "makeFree" | "grantCredits",
    amount?: number,
  ) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    try {
      const idToken = await current.getIdToken();
      await adminUpdateUser({ data: { idToken, uid, action, amount } });
      toast.success("Updated.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
    }
  };

  const announce = async (event: React.FormEvent) => {
    event.preventDefault();
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    try {
      const idToken = await current.getIdToken();
      await adminCreateAnnouncement({
        data: { idToken, title: title.trim(), body: body.trim(), level: "info" },
      });
      setTitle("");
      setBody("");
      toast.success("Announcement broadcast to all users.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not broadcast");
    }
  };

  const manageAnnouncement = async (id: string, action: "activate" | "deactivate" | "delete") => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    try {
      const idToken = await current.getIdToken();
      await adminManageAnnouncement({ data: { idToken, id, action } });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
    }
  };

  const stats = data?.stats;
  const cards = [
    { label: "Total users", value: stats?.total ?? 0, icon: Users },
    { label: "Online now", value: stats?.online ?? 0, icon: Wifi },
    { label: "Premium users", value: stats?.premium ?? 0, icon: Crown },
    { label: "Suspended", value: stats?.suspended ?? 0, icon: Ban },
    { label: "Credits in circulation", value: stats?.credits ?? 0, icon: Coins },
  ];

  const activity = analytics?.activity;
  const activityCards = [
    { label: "Active today", value: activity?.activeToday ?? 0, icon: Activity },
    { label: "Active this week", value: activity?.activeWeek ?? 0, icon: Activity },
    { label: "New signups today", value: activity?.signupsToday ?? 0, icon: UserPlus },
    { label: "AI requests", value: activity?.requests ?? 0, icon: BarChart3 },
    { label: "Web searches", value: activity?.webSearches ?? 0, icon: BarChart3 },
  ];
  const maxDay = Math.max(1, ...(analytics?.usageByDay ?? []).map((d) => d.requests));

  return (
    <>
      <PageHeader
        eyebrow="Administrator"
        title="Admin Dashboard"
        description="Live Firebase data. Every action is verified on the server before it runs."
      />
      <Section className="py-12">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Shield className="size-4 text-neon" /> Server-verified admin session
          </div>
          <Button variant="silver" size="sm" onClick={load} disabled={loading}>
            {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
            Refresh
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {cards.map(({ label, value, icon: Icon }) => (
            <div key={label} className="panel p-6">
              <Icon className="mb-3 size-5 text-neon" />
              <p className="font-display text-2xl font-bold">{value}</p>
              <p className="mt-1 text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-12 mb-4 text-lg font-semibold">AI usage analytics</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {activityCards.map(({ label, value, icon: Icon }) => (
            <div key={label} className="panel p-6">
              <Icon className="mb-3 size-5 text-neon" />
              <p className="font-display text-2xl font-bold">{value}</p>
              <p className="mt-1 text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          <div className="panel p-6 lg:col-span-2">
            <h3 className="mb-4 text-sm font-semibold">Requests per day (last 14 days)</h3>
            {(analytics?.usageByDay ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No AI usage recorded yet.</p>
            ) : (
              <div className="flex h-40 items-end gap-2">
                {analytics!.usageByDay.map((d) => (
                  <div key={d.day} className="flex flex-1 flex-col items-center gap-2">
                    <div
                      className="w-full rounded-t bg-neon/60"
                      style={{ height: `${Math.max(4, (d.requests / maxDay) * 100)}%` }}
                      title={`${d.requests} requests · ${d.tokens} tokens`}
                    />
                    <span className="text-[10px] text-muted-foreground">{d.day.slice(5)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="panel p-6">
            <h3 className="mb-4 text-sm font-semibold">Token usage</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Input tokens</dt>
                <dd>{analytics?.tokens.input ?? 0}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Output tokens</dt>
                <dd>{analytics?.tokens.output ?? 0}</dd>
              </div>
              <div className="flex justify-between font-medium">
                <dt>Total</dt>
                <dd>{analytics?.tokens.total ?? 0}</dd>
              </div>
            </dl>
            <h3 className="mt-6 mb-2 text-sm font-semibold">By feature</h3>
            {(analytics?.byFeature ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No feature usage yet.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {analytics!.byFeature.map((f) => (
                  <li key={f.feature} className="flex justify-between">
                    <span className="capitalize">{f.feature}</span>
                    <span className="text-muted-foreground">
                      {f.requests} req · {f.tokens} tok
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <h2 className="mt-12 mb-4 text-lg font-semibold">Revenue</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="panel p-6">
            <DollarSign className="mb-3 size-5 text-neon" />
            <p className="font-display text-2xl font-bold">
              {analytics?.revenue.currency ?? "USD"} {(analytics?.revenue.total ?? 0).toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground uppercase">Lifetime revenue</p>
          </div>
          <div className="panel p-6">
            <DollarSign className="mb-3 size-5 text-neon" />
            <p className="font-display text-2xl font-bold">
              {analytics?.revenue.currency ?? "USD"} {(analytics?.revenue.last30d ?? 0).toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground uppercase">Last 30 days</p>
          </div>
          <div className="panel p-6">
            <BarChart3 className="mb-3 size-5 text-neon" />
            <p className="font-display text-2xl font-bold">
              {analytics?.revenue.transactions ?? 0}
            </p>
            <p className="mt-1 text-xs text-muted-foreground uppercase">Transactions</p>
          </div>
        </div>
        {(analytics?.revenue.recent ?? []).length > 0 && (
          <ul className="panel mt-4 divide-y divide-border/40 p-0 text-sm">
            {analytics!.revenue.recent.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-4 py-3">
                <span>{p.email || p.uid}</span>
                <span className="text-xs text-muted-foreground">{p.kind}</span>
                <span className="font-medium">
                  {p.currency} {p.amount.toFixed(2)}
                </span>
              </li>
            ))}
          </ul>
        )}

        <h2 className="mt-12 mb-4 text-lg font-semibold">Broadcast announcement</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <form className="panel space-y-3 p-6" onSubmit={announce}>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Announcement title"
              aria-label="Announcement title"
              maxLength={120}
              required
            />
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Message shown to every user at the top of the app"
              aria-label="Announcement message"
              maxLength={1000}
              required
            />
            <Button type="submit" variant="hero" size="sm">
              <Megaphone className="mr-2 size-4" />
              Broadcast
            </Button>
          </form>
          <div className="panel p-6">
            <h3 className="mb-3 text-sm font-semibold">Published announcements</h3>
            {(analytics?.announcements ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing published yet.</p>
            ) : (
              <ul className="space-y-3">
                {analytics!.announcements.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 text-sm">
                    <div className="flex-1">
                      <p className="font-medium">{a.title}</p>
                      <p className="text-xs text-muted-foreground">{a.body}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => manageAnnouncement(a.id, a.active ? "deactivate" : "activate")}
                    >
                      {a.active ? "Hide" : "Show"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Delete announcement"
                      onClick={() => manageAnnouncement(a.id, "delete")}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <h2 className="mt-12 mb-4 text-lg font-semibold">Error logs</h2>
        <div className="panel p-0">
          {(analytics?.errors ?? []).length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              No errors recorded. 🎉
            </p>
          ) : (
            <ul className="divide-y divide-border/40 text-sm">
              {analytics!.errors.map((e) => (
                <li key={e.id} className="flex items-start gap-3 px-4 py-3">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{e.message}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.source} · {e.uid} · {e.createdAt}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <h2 className="mt-12 mb-4 text-lg font-semibold">User management</h2>
        <div className="panel overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-border/60 text-xs text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Credits</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recent ?? []).map((u) => (
                <tr key={u.uid} className="border-b border-border/40 last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{u.fullName || "—"}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </td>
                  <td className="px-4 py-3 capitalize">{u.subscriptionPlan}</td>
                  <td className="px-4 py-3">{u.credits}</td>
                  <td className="px-4 py-3 text-xs">
                    {u.suspended ? (
                      <span className="text-destructive">Suspended</span>
                    ) : u.onlineStatus ? (
                      <span className="text-neon">Online</span>
                    ) : (
                      <span className="text-muted-foreground">Offline</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => act(u.uid, u.suspended ? "reactivate" : "suspend")}
                      >
                        {u.suspended ? "Reactivate" : "Suspend"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          act(u.uid, u.subscriptionPlan === "free" ? "makePremium" : "makeFree")
                        }
                      >
                        {u.subscriptionPlan === "free" ? "Make premium" : "Make free"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => act(u.uid, "grantCredits", 100)}
                      >
                        +100 credits
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && (data?.recent ?? []).length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                    No users yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>
      <LazyPanel>
        <AdminRoles />
        <AdminMonitoring />
        <AdminLearning />
        <AdminLearningStudio />
        <AdminLifeMatters />
        <AdminAiProviders />
        <AdminAudit />
        <AdminCreditControl />
        <AdminCredits />
        <AdminVideoProviders />
        <AdminHeygenVideo />
        <AdminBusiness />
      </LazyPanel>
    </>
  );
}
