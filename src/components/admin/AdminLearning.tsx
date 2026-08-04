import { useEffect, useState } from "react";
import { GraduationCap, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminLearningOverview, adminReviewSafetyFlag } from "@/lib/admin-learning.functions";

type Data = Awaited<ReturnType<typeof adminLearningOverview>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

export function AdminLearning() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setData(await adminLearningOverview({ data: { idToken: await token() } }));
      setDenied(null);
    } catch (error) {
      setDenied(error instanceof Error ? error.message : "Access denied");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (denied) {
    return (
      <Section className="py-8">
        <div className="panel p-6 text-sm text-muted-foreground">{denied}</div>
      </Section>
    );
  }

  const review = async (id: string) => {
    try {
      await adminReviewSafetyFlag({ data: { idToken: await token(), id } });
      toast.success("Flag marked reviewed.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the flag");
    }
  };

  const o = data?.overview;
  const cards = [
    { label: "Learner profiles", value: o?.learners ?? 0 },
    { label: "Under 13", value: o?.children ?? 0 },
    { label: "Consent on file", value: o?.consented ?? 0 },
    { label: "Active plans", value: o?.activeSubscriptions ?? 0 },
    { label: "Open safety flags", value: o?.openFlags ?? 0 },
  ];

  return (
    <Section className="py-12">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <GraduationCap className="size-5 text-neon" /> BQ Sqwad Learning
        </h2>
        <Button variant="silver" size="sm" onClick={load} disabled={loading}>
          {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="panel p-6">
            <p className="font-display text-2xl font-bold">{c.value}</p>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground uppercase">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="panel p-6">
          <h3 className="mb-3 text-sm font-semibold">Active plans by tier</h3>
          {Object.keys(o?.byPlan ?? {}).length === 0 ? (
            <p className="text-sm text-muted-foreground">No paid learning plans yet.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {Object.entries(o!.byPlan).map(([plan, count]) => (
                <li key={plan} className="flex justify-between">
                  <span className="capitalize">{plan}</span>
                  <span className="text-muted-foreground">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel p-6 lg:col-span-2">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="size-4 text-destructive" /> Child-safety flags
          </h3>
          {(o?.flags ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No safety flags. 🎉</p>
          ) : (
            <ul className="divide-y divide-border/40 text-sm">
              {o!.flags.map((f) => (
                <li key={f.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{f.excerpt}</p>
                    <p className="text-xs text-muted-foreground">
                      {f.reason} · {f.side} · {f.createdAt.slice(0, 19).replace("T", " ")}
                    </p>
                  </div>
                  {f.reviewed ? (
                    <span className="text-xs text-muted-foreground">Reviewed</span>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => review(f.id)}>
                      Mark reviewed
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">Learning subscriptions</h3>
      <div className="panel overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-border/60 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Expires</th>
            </tr>
          </thead>
          <tbody>
            {(data?.subscriptions ?? []).map((s) => (
              <tr key={s.uid} className="border-b border-border/40 last:border-0">
                <td className="px-4 py-3 text-xs">{s.uid}</td>
                <td className="px-4 py-3 capitalize">{s.planId}</td>
                <td className="px-4 py-3 capitalize">{s.period}</td>
                <td className="px-4 py-3 capitalize">{s.status}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {s.expiresAt.slice(0, 10) || "—"}
                </td>
              </tr>
            ))}
            {!loading && (data?.subscriptions ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  No learning subscriptions yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
