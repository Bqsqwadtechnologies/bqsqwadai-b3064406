/**
 * A29 Trash: deleted workspaces stay here for 30 days. Restore or delete for
 * good. Same screen on the Android app (CodronTrashDialog).
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { codronTrash } from "@/lib/codron.functions";
import { trashLabel } from "@/lib/codron-trash";

type Trashed = { id: string; name: string; template: string; trashedAt?: string; daysLeft: number };

export function TrashDialog({
  open,
  onOpenChange,
  idToken,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  idToken: () => Promise<string>;
  onRestored: () => void;
}) {
  const [items, setItems] = useState<Trashed[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const r = await codronTrash({ data: { idToken: await idToken(), action: "list" } });
      setItems(((r as { trash?: Trashed[] }).trash ?? []) as Trashed[]);
    } catch {
      setFailed(true);
    }
  }, [idToken]);
  useEffect(() => {
    if (open) {
      setItems(null);
      void load();
    }
  }, [open, load]);

  const run = async (action: "restore" | "delete_forever" | "empty", w?: Trashed) => {
    if (action === "delete_forever" && !window.confirm(`Delete "${w?.name}" for good? This can't be undone.`)) return;
    if (action === "empty" && !window.confirm("Delete everything in Trash for good? This can't be undone.")) return;
    setBusy(w?.id ?? action);
    try {
      await codronTrash({ data: { idToken: await idToken(), action, workspaceId: w?.id } });
      if (action === "restore") {
        toast.success(`"${w?.name}" is back in your workspaces.`);
        onRestored();
      } else toast.success("Deleted for good.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Trash</DialogTitle>
          <DialogDescription>
            Deleted workspaces stay here for 30 days with all their files. Restore one to keep
            working; publish it again if it had a live site.
          </DialogDescription>
        </DialogHeader>
        {failed && <p className="text-sm text-muted-foreground">Couldn't load Trash. Try again.</p>}
        {!failed && items === null && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}
        {items && items.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">Trash is empty.</p>
        )}
        {items && items.length > 0 && (
          <ul className="max-h-[50vh] divide-y divide-border overflow-auto">
            {items.map((w) => (
              <li key={w.id} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{w.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {w.template} · {trashLabel(w.trashedAt ?? "", Date.now())}
                  </div>
                </div>
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void run("restore", w)}>
                  {busy === w.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1 h-3.5 w-3.5" />}
                  Restore
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${w.name} for good`} disabled={busy !== null} onClick={() => void run("delete_forever", w)}>
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {items && items.length > 1 && (
          <Button variant="outline" className="text-destructive" disabled={busy !== null} onClick={() => void run("empty")}>
            Empty Trash
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
