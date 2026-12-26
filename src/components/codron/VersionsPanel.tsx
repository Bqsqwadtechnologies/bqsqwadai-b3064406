/**
 * BQ-Codron "Versions" panel: save a snapshot of every file and restore any
 * earlier version in one tap. Restoring first saves the current state, so it
 * can always be undone. Same feature in the Android app.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { History, Loader2, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export type Checkpoint = { version: number; sha: string; createdAt: string; label: string };
type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

function when(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const mins = Math.round((Date.now() - t) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return new Date(t).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function VersionsPanel({ act, onRestored }: { act: Act; onRestored?: () => void }) {
  const [list, setList] = useState<Checkpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<"save" | number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setList(((await act({ action: "checkpoints" })).checkpoints as Checkpoint[]) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load versions.");
    } finally {
      setLoading(false);
    }
  }, [act]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setBusy("save");
    try {
      const r = await act({ action: "checkpoint", label: label.trim() || "Saved by you" });
      const cp = r.checkpoint as Checkpoint;
      toast.success(`Saved version v${cp.version}`);
      setLabel("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save a version.");
    } finally {
      setBusy(null);
    }
  };

  const restore = async (v: number) => {
    if (
      !window.confirm(
        `Restore every file to v${v}? Your current files are saved as a new version first, so you can undo this.`,
      )
    )
      return;
    setBusy(v);
    try {
      await act({ action: "restore", version: v });
      toast.success(`Restored v${v}`);
      onRestored?.();
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not restore that version.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-3">
      <div className="rounded-xl border bg-card p-4">
        <div className="mb-1 flex items-center gap-2 font-medium">
          <History className="h-4 w-4 text-primary" /> Versions
        </div>
        <p className="mb-3 text-sm text-muted-foreground">
          Save a snapshot before big changes. BQ-Codron also saves versions on its own before risky
          work.
        </p>
        <div className="flex gap-2">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="What changed? (optional)"
            maxLength={120}
            onKeyDown={(e) => e.key === "Enter" && void save()}
          />
          <Button onClick={save} disabled={busy !== null}>
            {busy === "save" ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-1 h-4 w-4" />
            )}
            Save version
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading versions…
        </div>
      ) : error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          {error}{" "}
          <button className="underline" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No versions yet. Save one to be able to go back later.
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {list.map((c, i) => (
            <li
              key={c.version}
              className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2"
            >
              <Badge variant={i === 0 ? "default" : "secondary"}>v{c.version}</Badge>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.label}</div>
                <div className="text-xs text-muted-foreground">
                  {when(c.createdAt)} · {c.sha}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => void restore(c.version)}
              >
                {busy === c.version ? (
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="mr-1 h-3.5 w-3.5" />
                )}
                Restore
              </Button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
