import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw, Search, ShieldCheck, UserRound, AlertTriangle } from "lucide-react";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminFindUser, getClientDiagnosticsAdmin } from "@/lib/admin-extra.functions";
import { AdminCreditControl } from "@/components/admin/AdminCreditControl";

type SearchResult = Awaited<ReturnType<typeof adminFindUser>>["matches"][number];
type Diagnostic = Awaited<ReturnType<typeof getClientDiagnosticsAdmin>>["diagnostics"][number];

async function adminToken() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Sign in with an administrator account first.");
  return user.getIdToken();
}

export function AdminSupportConsole() {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingDiagnostics, setLoadingDiagnostics] = useState(false);
  const [error, setError] = useState("");

  const loadDiagnostics = useCallback(async () => {
    setLoadingDiagnostics(true);
    setError("");
    try {
      const result = await getClientDiagnosticsAdmin({ data: { idToken: await adminToken(), limit: 100 } });
      setDiagnostics(result.diagnostics);
    } catch {
      setError("Could not load app diagnostics. Confirm your admin access and retry.");
    } finally {
      setLoadingDiagnostics(false);
    }
  }, []);

  useEffect(() => { void loadDiagnostics(); }, [loadDiagnostics]);

  const searchUsers = async () => {
    if (query.trim().length < 2) {
      setError("Enter at least two characters: email, name or user ID.");
      return;
    }
    setLoadingUsers(true);
    setError("");
    try {
      const result = await adminFindUser({ data: { idToken: await adminToken(), query: query.trim() } });
      setMatches(result.matches);
      setSelected(null);
      if (result.matches.length === 0) setError("No matching user was found.");
    } catch {
      setError("Could not search users. Confirm your admin access and retry.");
    } finally {
      setLoadingUsers(false);
    }
  };

  const visibleDiagnostics = selected
    ? diagnostics.filter((item) => item.refCode.toLowerCase() === query.trim().toLowerCase())
    : diagnostics;

  return (
    <div className="space-y-6">
      <Section title="User Support Console" description="Search accounts, inspect sanitized app errors, and open account-credit controls. Sensitive actions remain server-authorized and audited.">
        <div className="panel space-y-4 p-5">
          <div className="flex items-center gap-2">
            <UserRound className="size-5 text-primary" />
            <h3 className="font-semibold">Find a user</h3>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void searchUsers(); }} placeholder="Email, name, user ID or UID" aria-label="Search users" />
            <Button onClick={() => void searchUsers()} disabled={loadingUsers} className="gap-2">
              <Search className="size-4" /> {loadingUsers ? "Searching…" : "Search users"}
            </Button>
          </div>
          {error && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700 dark:text-amber-300">{error}</p>}
          {matches.length > 0 && (
            <div className="space-y-2">
              {matches.map((user) => (
                <button key={user.uid} type="button" onClick={() => setSelected(user)} className="w-full rounded-xl border border-border p-3 text-left transition hover:border-primary/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{user.fullName || user.email || user.uid}</span>
                    <span className="text-xs text-muted-foreground">{user.suspended ? "Suspended" : "Active"}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{user.email || "No email on profile"} · {user.uid}</p>
                  <p className="mt-1 text-sm">Credits: {user.credits} · Subscription credits: {user.subCredits} · Plan: {user.subscriptionPlan}</p>
                </button>
              ))}
            </div>
          )}
          {selected && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
              <p className="font-semibold">{selected.fullName || selected.email || selected.uid}</p>
              <p className="break-all text-sm text-muted-foreground">User ID: {selected.uid}</p>
              <p className="mt-1 text-sm">Current plan: {selected.subscriptionPlan} · Credits: {selected.credits} · Subscription credits: {selected.subCredits}</p>
              <p className="mt-2 text-xs text-muted-foreground">Use the credit controls below for audited balance corrections. A provider OAuth connection cannot be silently re-authorized by an administrator; the user must approve access again.</p>
            </div>
          )}
        </div>
      </Section>

      <Section title="App diagnostics" description="Recent sanitized errors from the app. Reference codes, route, safe code and app/device versions are shown; message content, tokens and emails are not collected by this diagnostics feed.">
        <div className="panel space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2"><Activity className="size-5 text-primary" /><h3 className="font-semibold">Latest reports</h3></div>
            <Button variant="outline" size="sm" onClick={() => void loadDiagnostics()} disabled={loadingDiagnostics} className="gap-2"><RefreshCw className="size-4" />{loadingDiagnostics ? "Refreshing…" : "Refresh"}</Button>
          </div>
          {diagnostics.length === 0 && !loadingDiagnostics && <p className="text-sm text-muted-foreground">No client diagnostics have been received yet.</p>}
          <div className="space-y-3">
            {visibleDiagnostics.map((item) => (
              <article key={item.id || item.refCode} className="rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><AlertTriangle className={item.severity === "warning" ? "size-4 text-amber-600" : "size-4 text-primary"} /><span className="font-semibold">{item.refCode || "No reference"}</span></div>
                  <span className="text-xs text-muted-foreground">{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Time unavailable"}</span>
                </div>
                <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                  <p><span className="text-muted-foreground">Route:</span> <code>{item.route}</code></p>
                  <p><span className="text-muted-foreground">Step:</span> <code>{item.step}</code></p>
                  <p><span className="text-muted-foreground">Safe code:</span> <code>{item.safeCode}</code></p>
                  <p><span className="text-muted-foreground">HTTP status:</span> {item.httpStatus || "Not supplied"}</p>
                  <p><span className="text-muted-foreground">App version:</span> {item.appVersion}</p>
                  <p><span className="text-muted-foreground">Android:</span> {item.androidVersion}</p>
                  <p><span className="text-muted-foreground">Signed in:</span> {item.signedIn ? "Yes" : "No"}</p>
                </div>
                {item.note && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-muted/60 p-3 text-sm">{item.note}</p>}
              </article>
            ))}
          </div>
          {selected && <p className="text-xs text-muted-foreground">Client reports intentionally do not contain account IDs, so this list cannot prove which report belongs to the selected user. Ask the user for the reference code shown in their app.</p>}
        </div>
      </Section>

      <Section title="Credit correction" description="Existing audited credit controls are included here so support does not need to leave this console.">
        <AdminCreditControl />
      </Section>
      <Section title="Admin safety" description="Plan changes, suspensions and OAuth reconnections must use their dedicated server-verified controls. Never ask a user to share passwords, sign-in codes or access tokens.">
        <div className="panel flex items-start gap-3 p-4">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="text-sm text-muted-foreground">This console does not impersonate users or bypass provider consent. Use the existing Monetization and Security &amp; roles sections for plan and account-state operations, and ask the user to authorize a connector again when required.</div>
        </div>
      </Section>
    </div>
  );
}
