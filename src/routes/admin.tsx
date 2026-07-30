import { useEffect, useState } from "react";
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    </>
  );
}