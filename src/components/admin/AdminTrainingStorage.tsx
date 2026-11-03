import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";

const WORKER = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

type StorageSnapshot = { assetCount: number; uploadedCount: number; pendingCount: number; totalBytes: number; workspaceCount: number; consentedUsers: number; contributionRecords: number; candidateCount: number; typeCounts: Record<string, number>; truncated: boolean; updatedAt: string };

type Candidate = {
  id: string;
  reviewStatus: "pending" | "approved" | "rejected";
  consentVersion: string;
  tokenEstimate: number;
  createdAt: string;
  language: string;
};

function formatStorageBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return (bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 2) + " " + units[index];
}

async function adminToken() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Sign in as an administrator first.");
  return user.getIdToken();
}

async function workerRequest(path: string, method = "GET", payload?: unknown) {
  const response = await fetch(WORKER + path, {
    method,
    headers: {
      Authorization: "Bearer " + await adminToken(),
      Accept: "application/json",
      ...(payload === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Training Storage request failed.");
  return body;
}

/** Admin-only review surface. Candidate message contents are never listed in this dashboard. */
export function AdminTrainingStorage() {
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">("pending");
  const [items, setItems] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [storage, setStorage] = useState<StorageSnapshot | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [body, storageBody] = await Promise.all([
        workerRequest("/admin/training-candidates?status=" + status + "&limit=100"),
        workerRequest("/admin/training-storage"),
      ]);
      setItems(Array.isArray(body.items) ? body.items : []);
      setStorage(storageBody as StorageSnapshot);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load training candidates.");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { void refresh(); }, [refresh]);

  const build = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const body = await workerRequest("/admin/training-candidates/build", "POST", {});
      setNotice(body.skipped ? "Candidate preparation is disabled by the server feature flag." : "Created " + Number(body.created || 0) + " candidate(s).");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Candidate preparation failed.");
    } finally {
      setBusy(false);
    }
  };

  const review = async (id: string, next: "approved" | "rejected") => {
    setBusy(true);
    try {
      await workerRequest("/admin/training-candidates/status", "POST", { id, status: next });
      toast.success(next === "approved" ? "Candidate approved." : "Candidate rejected.");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Review could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const exportApproved = async () => {
    setBusy(true);
    try {
      const body = await workerRequest("/admin/training-candidates/export", "POST", {});
      const blob = new Blob([String(body.jsonl || "")], { type: "application/x-ndjson;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bq-sqwad-approved-training-" + new Date().toISOString().slice(0, 10) + ".jsonl";
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice("Exported " + Number(body.manifest?.count || 0) + " approved text-only candidate(s).");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Approved export failed.");
    } finally {
      setBusy(false);
    }
  };

  const exportBusinessConversations = async () => {
    setBusy(true);
    try {
      const body = await workerRequest("/admin/business-conversations/export", "POST", {});
      const blob = new Blob([String(body.jsonl || "")], { type: "application/x-ndjson;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bq-sqwad-business-conversations-" + new Date().toISOString().slice(0, 10) + ".jsonl";
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice("Exported " + Number(body.manifest?.count || 0) + " Business AI message(s). Direct identifiers are redacted." + (body.manifest?.truncated ? " Export reached the 500-message cap; older records need pagination before they can be included." : ""));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Business conversation export failed.");
    } finally {
      setBusy(false);
    }
  };

  const exportEncryptedVault = async () => {
    setBusy(true);
    try {
      const body = await workerRequest("/admin/business-vault/export", "POST", {});
      const blob = new Blob([String(body.jsonl || "")], { type: "application/x-ndjson;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bq-sqwad-encrypted-business-vault-" + new Date().toISOString().slice(0, 10) + ".jsonl";
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice("Exported " + Number(body.manifest?.count || 0) + " encrypted-vault message(s) from " + Number(body.manifest?.threadCount || 0) + " indexed thread(s). Direct identifiers are redacted." + (body.manifest?.truncated ? " Thread export reached its 500-thread cap." : ""));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Encrypted Business AI vault export failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-sm sm:p-7">
      <div>
        <h2 className="text-xl font-semibold">Training Storage</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Prepare and review opt-in, adult-eligible, text-only main-chat examples. Business and organization workspaces,
          team chats, private/secret chats, minors, attachments and detected identifiers are excluded. This prepares
          review data only; it does not train or publish a model.
        </p>
      </div>
      {storage && (
        <div className="space-y-3 rounded-2xl border border-border/70 p-4">
          <h3 className="font-semibold">Business training asset storage</h3>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Assets", storage.assetCount],
              ["Uploaded", storage.uploadedCount],
              ["Pending uploads", storage.pendingCount],
              ["Stored size", formatStorageBytes(storage.totalBytes)],
              ["Workspaces", storage.workspaceCount],
              ["Users with consent", storage.consentedUsers],
              ["Eligible contribution records", storage.contributionRecords],
              ["Prepared training candidates", storage.candidateCount],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-border/60 p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {storage.truncated && <p className="text-xs text-muted-foreground">Metrics are capped at the latest 500 records per source.</p>}
          <p className="text-xs text-muted-foreground">Updated {storage.updatedAt || "unknown"}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void build()} disabled={busy || loading}>{busy ? "Working…" : "Prepare eligible candidates"}</Button>
        <Button variant="outline" onClick={() => void exportApproved()} disabled={busy || loading}>Export approved JSONL</Button>
        <Button variant="outline" onClick={() => void exportBusinessConversations()} disabled={busy || loading}>Export Business AI conversations</Button>
        <Button variant="outline" onClick={() => void exportEncryptedVault()} disabled={busy || loading}>Export encrypted Business AI vault</Button>
        <Button variant="outline" onClick={() => void refresh()} disabled={busy || loading}>Refresh</Button>
      </div>
      {notice && <p className="rounded-xl border border-border/60 p-3 text-sm text-muted-foreground">{notice}</p>}
      <div className="flex flex-wrap gap-2">
        {(["pending", "approved", "rejected"] as const).map((value) => (
          <Button key={value} type="button" size="sm" variant={status === value ? "default" : "outline"} onClick={() => setStatus(value)} disabled={busy}>
            {value[0].toUpperCase() + value.slice(1)}
          </Button>
        ))}
      </div>
      {loading ? <p className="text-sm text-muted-foreground">Loading candidate metadata…</p> : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border/70 p-6 text-sm text-muted-foreground">No {status} candidates.</p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <article key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/60 p-3">
              <div className="min-w-0 flex-1">
                <p className="break-all text-sm font-medium">{item.id}</p>
                <p className="text-xs text-muted-foreground">
                  {item.language || "Unknown language"} · ~{Number(item.tokenEstimate || 0).toLocaleString()} tokens · consent {item.consentVersion || "unknown"}
                </p>
                <p className="text-xs text-muted-foreground">{item.createdAt || "Date unavailable"}</p>
              </div>
              {status === "pending" && (
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => void review(item.id, "approved")} disabled={busy}>Approve</Button>
                  <Button size="sm" variant="outline" onClick={() => void review(item.id, "rejected")} disabled={busy}>Reject</Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
