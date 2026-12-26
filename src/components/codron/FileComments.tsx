/**
 * A32: comments on the open file, optionally pinned to a line. Same on the
 * Android app (CodronFileComments). Rules: src/lib/codron-comments.ts.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Loader2, MessageSquare, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CODRON_ROLE_RANK, type CodronRole } from "@/lib/codron-access";
import { commentsForFile, type CodronComment } from "@/lib/codron-comments";

type Act = (p: Record<string, unknown>) => Promise<Record<string, unknown>>;

export function FileComments({
  act,
  path,
  role,
  myUid,
  onJump,
}: {
  act: Act;
  path: string;
  role: CodronRole;
  myUid: string;
  onJump: (line: number) => void;
}) {
  const [all, setAll] = useState<CodronComment[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setAll(((await act({ action: "comments" })).comments as CodronComment[]) ?? []);
    } catch {
      /* comments are optional; keep the editor usable */
    }
  }, [act]);
  useEffect(() => {
    void load();
  }, [load, path]);

  const mine = commentsForFile(all, path);
  const openCount = mine.filter((c) => !c.resolved).length;
  const rank = CODRON_ROLE_RANK[role];

  const run = async (payload: Record<string, unknown>, done?: string) => {
    setBusy(true);
    try {
      setAll(((await act(payload)).comments as CodronComment[]) ?? []);
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the comment. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    const n = Number.parseInt(line, 10);
    if (
      await run({ action: "comment_add", path, text, line: Number.isFinite(n) && n > 0 ? n : 0 }, "Comment added.")
    ) {
      setText("");
      setLine("");
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-border">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <MessageSquare className="h-4 w-4 text-muted-foreground" />
        Comments
        {openCount > 0 && (
          <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">{openCount}</span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="max-h-72 space-y-2 overflow-auto border-t border-border p-3">
          {mine.length === 0 && (
            <p className="text-xs text-muted-foreground">No comments on this file yet.</p>
          )}
          {mine.map((c) => (
            <div key={c.id} className={`rounded-md bg-muted/50 p-2 text-sm ${c.resolved ? "opacity-60" : ""}`}>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{c.authorName}</span>
                {c.line > 0 && (
                  <button type="button" className="underline" onClick={() => onJump(c.line)}>
                    line {c.line}
                  </button>
                )}
                <span>{new Date(c.at).toLocaleString()}</span>
                {c.resolved && <span>· resolved{c.resolvedBy ? ` by ${c.resolvedBy}` : ""}</span>}
                <span className="ml-auto flex gap-1">
                  {(c.authorUid === myUid || rank >= CODRON_ROLE_RANK.editor) && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={busy}
                      aria-label={c.resolved ? "Reopen comment" : "Resolve comment"}
                      onClick={() => void run({ action: "comment_resolve", commentId: c.id, resolved: !c.resolved })}
                    >
                      {c.resolved ? <RotateCcw className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                    </Button>
                  )}
                  {(c.authorUid === myUid || rank >= CODRON_ROLE_RANK.admin) && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={busy}
                      aria-label="Delete comment"
                      onClick={() => void run({ action: "comment_delete", commentId: c.id })}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words">{c.text}</p>
            </div>
          ))}
          <div className="flex flex-col gap-2 pt-1">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Leave a comment for your team"
              maxLength={1000}
              rows={2}
            />
            <div className="flex items-center gap-2">
              <Input
                value={line}
                onChange={(e) => setLine(e.target.value.replace(/\D/g, "").slice(0, 7))}
                placeholder="Line (optional)"
                inputMode="numeric"
                className="h-8 w-36"
                aria-label="Line number"
              />
              <Button size="sm" className="ml-auto" disabled={busy || !text.trim()} onClick={() => void add()}>
                {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                Comment
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
