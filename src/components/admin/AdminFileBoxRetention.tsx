import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";

const WORKER = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";
async function adminToken() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Sign in as an administrator first.");
  return user.getIdToken();
}
type Snapshot = {
  defaultRetentionDays: number;
  scannedAccounts: number;
  activeItems: number;
  expiredItems: number;
  updatedAt: string | null;
};

/** Super-admin Worker endpoint; no client-side Firestore access or secret read-back. */
export function AdminFileBoxRetention() {
  const [days, setDays] = useState(30);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`${WORKER}/admin/file-box-retention`, {
        headers: { Authorization: `Bearer ${await adminToken()}`, Accept: "application/json" },
        cache: "no-store",
      });
      const body = await response.json().catch(() => ({})) as Partial<Snapshot> & { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not load File Box retention.");
      const next = {
        defaultRetentionDays: [7, 14, 30, 90].includes(Number(body.defaultRetentionDays)) ? Number(body.defaultRetentionDays) : 30,
        scannedAccounts: Number(body.scannedAccounts || 0),
        activeItems: Number(body.activeItems || 0),
        expiredItems: Number(body.expiredItems || 0),
        updatedAt: body.updatedAt ?? null,
      };
      setSnapshot(next);
      setDays(next.defaultRetentionDays);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load File Box retention.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch(`${WORKER}/admin/file-box-retention`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await adminToken()}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ defaultRetentionDays: days }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not save File Box retention.");
      toast.success("Default File Box retention saved.");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save File Box retention.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-sm sm:p-7">
      <div>
        <h2 className="text-xl font-semibold text-foreground">File Box retention</h2>
        <p className="mt-1 text-sm text-muted-foreground">Set the default retention period for new File Box items and review the server usage snapshot. Existing user-specific retention choices remain unchanged.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {[7, 14, 30, 90].map((value) => (
          <Button key={value} type="button" variant={days === value ? "default" : "outline"} aria-pressed={days === value} onClick={() => setDays(value)} disabled={loading || saving}>
            {value} days
          </Button>
        ))}
      </div>
      <Button onClick={() => void save()} disabled={loading || saving || snapshot?.defaultRetentionDays === days}>
        {saving ? "Saving…" : "Save default retention"}
      </Button>
      {loading ? <p className="text-sm text-muted-foreground">Loading server snapshot…</p> : snapshot ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border/60 p-3"><dt className="text-xs text-muted-foreground">Accounts scanned</dt><dd className="text-2xl font-semibold tabular-nums">{snapshot.scannedAccounts}</dd></div>
          <div className="rounded-xl border border-border/60 p-3"><dt className="text-xs text-muted-foreground">Active saved items</dt><dd className="text-2xl font-semibold tabular-nums">{snapshot.activeItems}</dd></div>
          <div className="rounded-xl border border-border/60 p-3"><dt className="text-xs text-muted-foreground">Expired items awaiting cleanup</dt><dd className="text-2xl font-semibold tabular-nums">{snapshot.expiredItems}</dd></div>
          <div className="rounded-xl border border-border/60 p-3"><dt className="text-xs text-muted-foreground">Last configuration update</dt><dd className="text-sm font-medium">{snapshot.updatedAt || "Not recorded"}</dd></div>
        </dl>
      ) : null}
      <Button type="button" variant="outline" onClick={() => void refresh()} disabled={loading || saving}>Refresh snapshot</Button>
    </section>
  );
}
