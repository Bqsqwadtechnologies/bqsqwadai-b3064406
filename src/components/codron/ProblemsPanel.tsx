/**
 * BQ-Codron Problems (A3 + A5): type and lint errors as a list grouped by
 * file. Clicking one opens the file at that line. Same action ("problems")
 * and wording on Android.
 */
import { useState } from "react";
import { toast } from "sonner";
import { AlertCircle, AlertTriangle, CheckCircle2, ListChecks, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { groupProblems, type CodronProblem } from "@/lib/codron-diagnostics";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

const SOURCE_LABEL: Record<CodronProblem["source"], string> = {
  types: "Types",
  lint: "Lint",
  build: "Build",
  runtime: "Runtime",
  python: "Python",
};

export function ProblemList({
  problems,
  onOpen,
  compact = false,
}: {
  problems: CodronProblem[];
  onOpen: (path: string, line: number) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      {groupProblems(problems).map((g) => (
        <div key={g.file} className="rounded-lg border bg-background/60">
          <div className="truncate border-b px-3 py-1.5 font-mono text-xs font-medium">
            {g.file} <span className="text-muted-foreground">· {g.items.length}</span>
          </div>
          <ul>
            {g.items.map((p, i) => (
              <li key={`${p.line}:${p.column}:${i}`}>
                <button
                  type="button"
                  onClick={() => onOpen(p.file, p.line)}
                  className="flex w-full items-start gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                  title={`Open ${p.file} at line ${p.line}`}
                >
                  {p.severity === "error" ? (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-500"
                      aria-label="Error"
                    />
                  ) : (
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"
                      aria-label="Warning"
                    />
                  )}
                  <span className="min-w-0 flex-1 break-words">{p.message}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {SOURCE_LABEL[p.source]} · {p.line}:{p.column}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ProblemsPanel({
  act,
  onOpen,
}: {
  act: Act;
  onOpen: (path: string, line: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    problems: CodronProblem[];
    summary: string;
    checked: boolean;
  } | null>(null);

  const check = async () => {
    setBusy(true);
    try {
      setResult((await act({ action: "problems" })) as typeof result);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The check did not finish. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border bg-card p-4 shadow-[0_0_24px_-12px_hsl(var(--primary)/0.45)] lg:col-span-2">
      <div className="mb-1 flex items-center gap-2 font-medium">
        <ListChecks className="h-4 w-4 text-primary" />
        Problems
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        Checks types and code style without changing anything. Tap a problem to open the file at
        that line.
      </p>
      <Button onClick={() => void check()} disabled={busy}>
        {busy ? (
          <Loader2 className="mr-1 h-4 w-4 animate-spin" />
        ) : (
          <ListChecks className="mr-1 h-4 w-4" />
        )}
        {result ? "Check again" : "Check for problems"}
      </Button>
      {busy && !result && (
        <p className="mt-3 text-sm text-muted-foreground">
          Checking your project… this can take a minute.
        </p>
      )}
      {result && (
        <div className="mt-3 space-y-3">
          <p className="flex items-center gap-2 text-sm">
            {result.problems.length === 0 && result.checked ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            ) : null}
            {result.summary}
          </p>
          {result.problems.length > 0 && <ProblemList problems={result.problems} onOpen={onOpen} />}
        </div>
      )}
    </section>
  );
}
