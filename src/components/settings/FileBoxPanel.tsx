import { useCallback, useEffect, useState } from "react";
import { Download, FileText, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { getFirebaseAuth } from "@/lib/firebase";

type FileBoxItem = {
  id: string;
  title?: string;
  fileName?: string;
  mimeType?: string;
  size?: number;
  createdAt?: string;
  expiresAt?: string;
  content?: string;
  objectPath?: string;
};

async function authorizedFetch(path: string, init: RequestInit = {}) {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Please sign in to access your File Box.");
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const body = await response.clone().json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `File Box request failed (${response.status}).`);
  }
  return response;
}

function formatBytes(bytes: number | undefined) {
  const size = Number(bytes || 0);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** Shared cloud File Box: the same Firebase/Worker records used by Android. */
export function FileBoxPanel() {
  const [items, setItems] = useState<FileBoxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await authorizedFetch("/api/native/files");
      const data = await response.json() as { items?: FileBoxItem[] };
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (error) {
      if (!quiet) toast.error(error instanceof Error ? error.message : "Could not load your File Box.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onFocus = () => { void refresh(true); };
    const timer = window.setInterval(() => { void refresh(true); }, 30000);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const explainUploadUnavailable = () => {
    toast.info("Direct File Box uploads are temporarily unavailable. Attach a file in chat to save it to your File Box.");
  };

  const download = async (item: FileBoxItem) => {
    setBusyId(item.id);
    try {
      // The authenticated Worker download route handles both object-store
      // uploads and inline text entries without exposing file bytes in list APIs.
      const response = await authorizedFetch(`/api/native/files?action=download&id=${encodeURIComponent(item.id)}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = item.fileName || item.title || "bq-file";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not download this file.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (item: FileBoxItem) => {
    if (!window.confirm(`Delete “${item.fileName || item.title || "this file"}” from your cloud File Box?`)) return;
    setBusyId(item.id);
    try {
      await authorizedFetch(`/api/native/files?id=${encodeURIComponent(item.id)}`, { method: "DELETE" });
      setItems((current) => current.filter((row) => row.id !== item.id));
      toast.success("File deleted from your cloud File Box.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this file.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="panel space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight">Cloud File Box</h2>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Your chat attachments are saved to your account so you can reuse them on the website and Android app. Direct uploads from this screen are temporarily unavailable.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => void refresh()} disabled={loading} aria-label="Refresh File Box">
            <RefreshCw className={`mr-2 size-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button type="button" variant="outline" onClick={explainUploadUnavailable} aria-label="Direct File Box uploads temporarily unavailable">
            <Upload className="mr-2 size-4" /> Upload unavailable
          </Button>
        </div>
      </div>
      {loading ? (
        <div className="py-8 text-center text-sm text-muted-foreground"><Spinner className="mx-auto mb-3 size-12" />Loading your cloud files…</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <FileText className="mx-auto mb-3 size-8 text-muted-foreground" />
          <p className="font-medium">Your File Box is empty</p>
          <p className="mt-1 text-sm text-muted-foreground">Attach a file in chat and it will be saved here for reuse across your signed-in devices.</p>
        </div>
      ) : (
        <div className="divide-y divide-border/70">
          {items.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{item.fileName || item.title || "Saved file"}</p>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(item.size)} · {item.mimeType || "File"}
                  {item.createdAt ? ` · Added ${new Date(item.createdAt).toLocaleDateString()}` : ""}
                  {item.expiresAt ? ` · Retained until ${new Date(item.expiresAt).toLocaleDateString()}` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => void download(item)} disabled={busyId === item.id}>
                  <Download className="mr-1 size-4" /> Download
                </Button>
                <Button type="button" size="sm" variant="destructive" onClick={() => void remove(item)} disabled={busyId === item.id}>
                  <Trash2 className="mr-1 size-4" /> Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Files follow the File Box retention policy. Signing out or reinstalling the app does not remove files saved to your account.</p>
    </section>
  );
}
