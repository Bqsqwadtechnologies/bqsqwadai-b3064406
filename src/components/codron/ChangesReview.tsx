/**
 * BQ-Codron Changes review (A24): every changed file with its diff and Keep /
 * Undo buttons. Undo saves a version first, so it can be reversed from the
 * Versions tab. Same actions ("discard_file", "keep_files") on Android.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileMinus,
  FilePlus,
  FileText,
  Loader2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { parseChangedFiles, splitDiffByFile, type ChangedFile } from "@/lib/codron-diagnostics";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;
type Changes = { status: string; diff: string; git: boolean } | null;

const KIND: Record<ChangedFile["kind"], { label: string; cls: string }> = {
  added: { label: "New", cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  modified: { label: "Changed", cls: "bg-sky-500/15 text-sky-600 dark:text-sky-400" },
  deleted: { label: "Deleted", cls: "bg-red-500/15 text-red-600 dark:text-red-400" },
  renamed: { label: "Renamed", cls: "bg-violet-500/15 text-violet-600 dark:text-violet-400" },
};

function DiffLines({ text }: { text: string }) {
  return (
    <div className="overflow-auto border-t font-mono text-[12px] leading-5">
      {text
        .split("\n")
        .filter((l) => !l.startsWith("diff --git") && !l.startsWith("index "))
        .map((line, i) => {
          const cls = line.startsWith("@@")
            ? "text-sky-500"
            : line.startsWith("+") && !line.startsWith("+++")
              ? "bg-green-500/10 text-green-600 dark:text-green-400"
              : line.startsWith("-") && !line.startsWith("---")
                ? "bg-red-500/10 text-red-600 dark:text-red-400"
                : "text-muted-foreground";
          return (
            <div key={i} className={`whitespace-pre px-3 ${cls}`}>
              {line || " "}
            </div>
          );
        })}
    </div>
  );
}

export function ChangesReview({
  data,
  act,
  canEdit,
  onChanged,
  onOpen,
}: {
  data: Changes;
  act: Act;
  canEdit: boolean;
  onChanged: () => void;
  onOpen: (path: string) => void;
}) {
  const files = useMemo(() => parseChangedFiles(data?.status ?? ""), [data]);
  const diffs = useMemo(() => splitDiffByFile(data?.diff ?? ""), [data]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  if (!data) return <div className="m-auto text-sm text-muted-foreground">Loading changes…</div>;
  if (!files.length)
    return (
      <div className="m-auto text-sm text-muted-foreground">
        No changes since the last saved version.
      </div>
    );

  const run = async (key: string, payload: Record<string, unknown>, done: string) => {
    setBusy(key);
    try {
      await act(payload);
      toast.success(done);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-auto">
      {canEdit && (
        <div className="flex items-center justify-between rounded-xl border bg-card px-3 py-2 text-sm">
          <span>
            {files.length} changed file{files.length === 1 ? "" : "s"}. Keep the ones you're happy
            with, or undo any file.
          </span>
          <Button
            size="sm"
            disabled={busy !== null}
            onClick={() =>
              void run(
                "__all",
                { action: "keep_files", paths: files.map((f) => f.path) },
                "All changes kept.",
              )
            }
          >
            {busy === "__all" ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="mr-1 h-3.5 w-3.5" />
            )}
            Keep all
          </Button>
        </div>
      )}
      {files.map((f) => {
        const isOpen = open[f.path] ?? files.length <= 3;
        const diff = diffs[f.path];
        const Icon = f.kind === "added" ? FilePlus : f.kind === "deleted" ? FileMinus : FileText;
        return (
          <div key={f.path} className="overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={() => setOpen((o) => ({ ...o, [f.path]: !isOpen }))}
                aria-expanded={isOpen}
              >
                {isOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <Icon className="h-4 w-4 text-muted-foreground" />
                <span className="truncate font-mono text-sm">{f.path}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${KIND[f.kind].cls}`}
                >
                  {KIND[f.kind].label}
                </span>
              </button>
              {f.kind !== "deleted" && (
                <Button size="sm" variant="ghost" onClick={() => onOpen(f.path)}>
                  Open
                </Button>
              )}
              {canEdit && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        f.path + ":keep",
                        { action: "keep_files", paths: [f.path] },
                        `Kept ${f.path}`,
                      )
                    }
                  >
                    {busy === f.path + ":keep" ? (
                      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="mr-1 h-3.5 w-3.5" />
                    )}
                    Keep
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => setConfirm(f.path)}
                  >
                    {busy === f.path + ":undo" ? (
                      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Undo2 className="mr-1 h-3.5 w-3.5" />
                    )}
                    Undo
                  </Button>
                </>
              )}
            </div>
            {isOpen && diff && <DiffLines text={diff} />}
            {isOpen && !diff && (
              <p className="border-t px-3 py-2 text-xs text-muted-foreground">
                No line changes to show for this file.
              </p>
            )}
          </div>
        );
      })}
      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo changes to this file?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm} goes back to its last saved version
              {files.find((f) => f.path === confirm)?.kind === "added"
                ? " (it is new, so it will be removed)"
                : ""}
              . A version is saved first, so you can bring it back from Versions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const p = confirm;
                setConfirm(null);
                if (p)
                  void run(
                    p + ":undo",
                    { action: "discard_file", path: p },
                    `Undid changes to ${p}`,
                  );
              }}
            >
              Undo file
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
