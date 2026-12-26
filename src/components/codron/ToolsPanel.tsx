/**
 * BQ-Codron "Tools" panel: run tests, lint & auto-fix, install packages, check
 * site quality (performance, accessibility, SEO) and import from / push to
 * GitHub. Same actions in the Android app through /api/native/codron.
 */
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  FlaskConical,
  Gauge,
  Github,
  Loader2,
  Package,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { GitSyncCard } from "./GitSyncCard";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

type Tests = {
  runner: string;
  passed: boolean;
  passedCount: number;
  failedCount: number;
  failures: string[];
  tail: string;
  noTests: boolean;
};
type Audit = {
  folder: string;
  score: Record<string, number>;
  findings: Array<{ area: string; severity: "high" | "medium" | "low"; message: string }>;
};

function Card({
  icon,
  title,
  hint,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="mb-1 flex items-center gap-2 font-medium">
        {icon}
        {title}
      </div>
      <p className="mb-3 text-sm text-muted-foreground">{hint}</p>
      {children}
    </section>
  );
}

function ScoreRing({ label, value }: { label: string; value: number }) {
  const color = value >= 90 ? "text-emerald-500" : value >= 50 ? "text-amber-500" : "text-red-500";
  const deg = Math.round((value / 100) * 360);
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={`grid h-14 w-14 place-items-center rounded-full ${color}`}
        style={{ background: `conic-gradient(currentColor ${deg}deg, hsl(var(--muted)) 0deg)` }}
        aria-label={`${label} ${value} out of 100`}
      >
        <div className="grid h-11 w-11 place-items-center rounded-full bg-card text-sm font-semibold text-foreground">
          {value}
        </div>
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

export function ToolsPanel({ act, onChanged }: { act: Act; onChanged?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [tests, setTests] = useState<Tests | null>(null);
  const [filter, setFilter] = useState("");
  const [lint, setLint] = useState<{ clean: boolean; output: string } | null>(null);
  const [fix, setFix] = useState(true);
  const [pkgs, setPkgs] = useState("");
  const [dev, setDev] = useState(false);
  const [install, setInstall] = useState<{ ok: boolean; manager: string; output: string } | null>(
    null,
  );
  const [audit, setAudit] = useState<Audit | null>(null);
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [message, setMessage] = useState("");

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work. Please try again.");
    } finally {
      setBusy(null);
    }
  };
  const spin = (key: string, icon: ReactNode) =>
    busy === key ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : icon;

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4 py-3 lg:grid-cols-2">
      <Card
        icon={<FlaskConical className="h-4 w-4 text-primary" />}
        title="Run tests"
        hint="Finds your test runner (vitest, jest, pytest, gradle, cargo, go) and runs it."
      >
        <div className="flex gap-2">
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Only this file or name (optional)"
          />
          <Button
            disabled={busy !== null}
            onClick={() =>
              run("tests", async () => {
                const r = await act({
                  action: "run_tests",
                  ...(filter.trim() ? { filter: filter.trim() } : {}),
                });
                setTests(r.tests as Tests);
              })
            }
          >
            {spin("tests", <FlaskConical className="mr-1 h-4 w-4" />)}Run
          </Button>
        </div>
        {tests && (
          <div className="mt-3 space-y-2 text-sm">
            {tests.noTests ? (
              <p className="text-muted-foreground">
                No tests found yet. Ask BQ-Codron to add some.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  {tests.passed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-500" />
                  )}
                  <span className="font-medium">
                    {tests.passed ? "All tests passed" : "Some tests failed"}
                  </span>
                  <Badge variant="secondary">{tests.runner}</Badge>
                  <span className="text-muted-foreground">
                    {tests.passedCount} passed · {tests.failedCount} failed
                  </span>
                </div>
                {tests.failures.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-5 text-xs text-red-600 dark:text-red-400">
                    {tests.failures.map((f) => (
                      <li key={f} className="break-all font-mono">
                        {f}
                      </li>
                    ))}
                  </ul>
                )}
                <details>
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    Full output
                  </summary>
                  <pre className="mt-1 max-h-56 overflow-auto rounded bg-muted p-2 text-xs">
                    {tests.tail}
                  </pre>
                </details>
              </>
            )}
          </div>
        )}
      </Card>

      <Card
        icon={<Sparkles className="h-4 w-4 text-primary" />}
        title="Lint & auto-fix"
        hint="Runs eslint, prettier, ruff or ktlint and fixes what can be fixed automatically."
      >
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={fix} onCheckedChange={setFix} /> Apply fixes
          </label>
          <Button
            disabled={busy !== null}
            onClick={() =>
              run("lint", async () => {
                const r = await act({ action: "lint", fix });
                setLint(r.lint as { clean: boolean; output: string });
                if (fix) onChanged?.();
              })
            }
          >
            {spin("lint", <Sparkles className="mr-1 h-4 w-4" />)}
            {fix ? "Fix code" : "Check code"}
          </Button>
        </div>
        {lint && (
          <div className="mt-3 text-sm">
            <div className="mb-1 flex items-center gap-2 font-medium">
              {lint.clean ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <XCircle className="h-4 w-4 text-amber-500" />
              )}
              {lint.clean ? "Code looks clean" : "A few issues need a manual fix"}
            </div>
            <pre className="max-h-56 overflow-auto rounded bg-muted p-2 text-xs">
              {lint.output || "No output."}
            </pre>
          </div>
        )}
      </Card>

      <Card
        icon={<Gauge className="h-4 w-4 text-primary" />}
        title="Site quality check"
        hint="Scores the built page for performance, accessibility, SEO and best practices."
      >
        <Button
          disabled={busy !== null}
          onClick={() =>
            run("audit", async () => {
              setAudit((await act({ action: "audit" })).audit as Audit);
            })
          }
        >
          {spin("audit", <Gauge className="mr-1 h-4 w-4" />)}Check site
        </Button>
        {audit && (
          <div className="mt-4 space-y-3">
            <div className="flex justify-around">
              <ScoreRing label="Performance" value={audit.score.performance ?? 0} />
              <ScoreRing label="Accessibility" value={audit.score.accessibility ?? 0} />
              <ScoreRing label="SEO" value={audit.score.seo ?? 0} />
              <ScoreRing label="Best practices" value={audit.score["best-practice"] ?? 0} />
            </div>
            {audit.findings.length === 0 ? (
              <p className="text-sm text-emerald-600">No issues found. Nice work.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {audit.findings.map((f) => (
                  <li key={f.message} className="flex gap-2">
                    <Badge
                      variant={f.severity === "high" ? "destructive" : "secondary"}
                      className="shrink-0 capitalize"
                    >
                      {f.severity}
                    </Badge>
                    <span>{f.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <Card
        icon={<Package className="h-4 w-4 text-primary" />}
        title="Install packages"
        hint="Uses the project's own package manager and saves the dependency."
      >
        <div className="flex gap-2">
          <Input
            value={pkgs}
            onChange={(e) => setPkgs(e.target.value)}
            placeholder="e.g. zod date-fns"
          />
          <Button
            disabled={busy !== null || !pkgs.trim()}
            onClick={() =>
              run("install", async () => {
                const r = await act({
                  action: "install",
                  packages: pkgs.trim().split(/[\s,]+/),
                  dev,
                });
                const res = r.install as { ok: boolean; manager: string; output: string };
                setInstall(res);
                if (res.ok) {
                  toast.success("Packages installed");
                  setPkgs("");
                  onChanged?.();
                }
              })
            }
          >
            {spin("install", <Package className="mr-1 h-4 w-4" />)}Install
          </Button>
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <Switch checked={dev} onCheckedChange={setDev} /> Development only
        </label>
        {install && (
          <pre className="mt-2 max-h-40 overflow-auto rounded bg-muted p-2 text-xs">
            {install.ok ? "Installed" : "Install failed"} with {install.manager}
            {"\n"}
            {install.output}
          </pre>
        )}
      </Card>

      <GitSyncCard act={act} onChanged={onChanged} />

      <Card
        icon={<Github className="h-4 w-4 text-primary" />}
        title="GitHub"
        hint="Import a repository or push your work, using your own connected GitHub account."
      >
        <div className="grid gap-2 sm:grid-cols-[1fr_8rem]">
          <Input
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            placeholder="owner/repository"
          />
          <Input value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="Branch" />
        </div>
        <Input
          className="mt-2"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Commit message (for push)"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy !== null || !repo.trim()}
            onClick={() =>
              run("import", async () => {
                await act({
                  action: "github_import",
                  repo: repo.trim(),
                  ...(branch.trim() && branch !== "main" ? { branch: branch.trim() } : {}),
                });
                toast.success("Repository imported");
                onChanged?.();
              })
            }
          >
            {spin("import", <Github className="mr-1 h-4 w-4" />)}Import
          </Button>
          <Button
            disabled={busy !== null || !repo.trim()}
            onClick={() =>
              run("push", async () => {
                if (
                  !window.confirm(
                    `Commit all changes and push to ${repo.trim()} (${branch || "main"})?`,
                  )
                )
                  return;
                const r = await act({
                  action: "github_push",
                  repo: repo.trim(),
                  branch: branch.trim() || "main",
                  message: message.trim() || "Update from BQ-Codron",
                });
                toast.success("Pushed to GitHub", {
                  action: {
                    label: "Open",
                    onClick: () => window.open(String(r.url), "_blank", "noopener"),
                  },
                });
              })
            }
          >
            {spin("push", <Github className="mr-1 h-4 w-4" />)}Push
          </Button>
        </div>
      </Card>
    </div>
  );
}
