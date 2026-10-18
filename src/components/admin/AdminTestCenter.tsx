/** Admin Test Center — run real pass/fail checks against every major feature. */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, AlertTriangle, Play, Loader2, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { runAdminTests, listAdminTestRuns } from "@/lib/admin-test-center.functions";
import type { TestRun, TestStatus } from "@/lib/admin-test-center.server";

function StatusIcon({ status }: { status: TestStatus }) {
  if (status === "pass") return <CheckCircle2 className="h-4 w-4 text-emerald-500" />;
  if (status === "warn") return <AlertTriangle className="h-4 w-4 text-amber-500" />;
  return <XCircle className="h-4 w-4 text-red-500" />;
}

export function AdminTestCenter() {
  const { user } = useAuth();
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const idToken = await user.getIdToken();
    const r = await listAdminTestRuns({ data: { idToken } });
    setRuns(r.runs);
  }, [user]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const run = async () => {
    if (!user) return;
    setRunning(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const r = await runAdminTests({ data: { idToken } });
      setRuns((prev) => [r.run, ...prev].slice(0, 10));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The test run failed.");
    } finally {
      setRunning(false);
    }
  };

  const latest = runs[0];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>Test Center</CardTitle>
            <CardDescription>
              Run real checks against every major feature — AI chat, search, payments, live streaming, push and the
              Business AI privacy guard — before changes go live.
            </CardDescription>
          </div>
          <Button onClick={run} disabled={running || !user}>
            {running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
            {running ? "Running…" : "Run all tests"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <p className="text-sm text-red-500">{error}</p>}
          {latest ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Latest run · {new Date(latest.at).toLocaleString()}</span>
                <Badge variant="secondary">{latest.passed} passed</Badge>
                {latest.warned > 0 && <Badge variant="outline">{latest.warned} warnings</Badge>}
                {latest.failed > 0 && <Badge variant="destructive">{latest.failed} failed</Badge>}
              </div>
              <ul className="divide-y divide-border rounded-lg border">
                {latest.results.map((r) => (
                  <li key={r.id} className="flex items-start gap-3 p-3">
                    <StatusIcon status={r.status} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{r.label}</p>
                      <p className="text-xs text-muted-foreground">{r.detail}</p>
                    </div>
                    <span className="text-xs text-muted-foreground">{r.ms} ms</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No test runs yet. Press “Run all tests” to check every feature.</p>
          )}
        </CardContent>
      </Card>

      {runs.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4" /> Previous runs
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {runs.slice(1).map((r) => (
                <li key={r.id} className="flex items-center gap-3">
                  {r.failed > 0 ? (
                    <XCircle className="h-4 w-4 text-red-500" />
                  ) : r.warned > 0 ? (
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  )}
                  <span>{new Date(r.at).toLocaleString()}</span>
                  <span className="text-muted-foreground">
                    {r.passed} passed · {r.failed} failed · {r.warned} warnings — {r.actor}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
