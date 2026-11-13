import { Copy, ExternalLink, Plug, ShieldCheck, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";
import { extractComposioRedirect, validateComposioRedirect } from "@/lib/composio-link";

type Connector = {
  name: string;
  category: string;
  slug: string;
  color: string;
  description: string;
};

const CONNECTORS: Connector[] = [
  { name: "Google Drive", category: "Files & knowledge", slug: "googledrive", color: "4285F4", description: "Search and read files you authorize." },
  { name: "Google Calendar", category: "Productivity", slug: "googlecalendar", color: "4285F4", description: "Review events and prepare schedules." },
  { name: "Gmail", category: "Productivity", slug: "gmail", color: "EA4335", description: "Search mail and prepare drafts." },
  { name: "GitHub", category: "Development", slug: "github", color: "FFFFFF", description: "Review repositories, issues and pull requests." },
  { name: "Microsoft OneDrive", category: "Files & knowledge", slug: "one_drive", color: "0078D4", description: "Find and summarize authorized cloud files." },
  { name: "Microsoft Outlook", category: "Productivity", slug: "outlook", color: "0078D4", description: "Search mail and prepare drafts." },
  { name: "Dropbox", category: "Files & knowledge", slug: "dropbox", color: "0061FF", description: "Find and organize approved documents." },
  { name: "Notion", category: "Knowledge", slug: "notion", color: "FFFFFF", description: "Search authorized pages and notes." },
  { name: "Slack", category: "Team collaboration", slug: "slack", color: "E01E5A", description: "Search channels and summarize discussions." },
  { name: "Trello", category: "Project management", slug: "trello", color: "0052CC", description: "Review boards and organize tasks." },
  { name: "Linear", category: "Project management", slug: "linear", color: "5E6AD2", description: "Review issues and project status." },
  { name: "Google Docs", category: "Documents", slug: "googledocs", color: "4285F4", description: "Create and summarize documents after authorization." },
  { name: "Google Sheets", category: "Data", slug: "googlesheets", color: "34A853", description: "Analyze authorized spreadsheet data." },
  { name: "Google Meet", category: "Meetings", slug: "googlemeet", color: "00897B", description: "Prepare meeting notes from supported source material." },
  { name: "Figma", category: "Design", slug: "figma", color: "F24E1E", description: "Work with design references and handoff notes." },
  { name: "Jira", category: "Project management", slug: "jira", color: "0052CC", description: "Review issues and project status." },
  { name: "Salesforce", category: "CRM", slug: "salesforce", color: "00A1E0", description: "Search and manage authorized CRM records." },
  { name: "ServiceNow", category: "Enterprise workflows", slug: "servicenow", color: "81B5A1", description: "Access authorized IT service records and workflows." },
  { name: "Airtable", category: "Data", slug: "airtable", color: "18BFFF", description: "Work with approved records and tables." },
];

function ConnectorLogo({ connector }: { connector: Connector }) {
  return (
    <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border/70 bg-background p-2">
      <span aria-hidden="true" className="font-black tracking-tight text-primary">
        {connector.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2)}
      </span>
      <img
        src={`https://cdn.simpleicons.org/${connector.slug}/${connector.color}`}
        alt={`${connector.name} logo`}
        loading="lazy"
        className="absolute inset-0 m-auto size-8 object-contain"
        onError={(event) => { event.currentTarget.style.display = "none"; }}
      />
    </div>
  );
}

type ConnectorTool = { slug: string; name: string; description: string };

export function ConnectorsPanel() {
  const [selected, setSelected] = useState<Connector | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [toolsByToolkit, setToolsByToolkit] = useState<Record<string, ConnectorTool[]>>({});
  const [checkingToolkit, setCheckingToolkit] = useState<string | null>(null);
  const [statusByToolkit, setStatusByToolkit] = useState<Record<string, "connected" | "not-connected" | "error" | "setup-needed" | "needs-auth">>({});
  const [accountNameByToolkit, setAccountNameByToolkit] = useState<Record<string, string>>({});
  const [accessModeByToolkit, setAccessModeByToolkit] = useState<Record<string, "read_only" | "full_access">>({});
  const [savingAccessToolkit, setSavingAccessToolkit] = useState<string | null>(null);
  const [accessSaveError, setAccessSaveError] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [mcpTokenBusy, setMcpTokenBusy] = useState(false);

  const generateMcpToken = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) {
      setConnectionError("Sign in to BQ Sqwad AI before creating an agent connection.");
      return;
    }
    setMcpTokenBusy(true);
    setConnectionError(null);
    try {
      // Firebase ID tokens are short-lived (about one hour). The MCP server
      // verifies their signature, issuer and project audience before dispatch.
      setMcpToken(await user.getIdToken(true));
    } catch {
      setConnectionError("Could not create a connection token. Please sign in again.");
    } finally {
      setMcpTokenBusy(false);
    }
  };

  const copyMcpToken = async () => {
    if (!mcpToken) return;
    try {
      await navigator.clipboard.writeText(mcpToken);
    } catch {
      setConnectionError("Clipboard access failed. Generate a new token and try again.");
    }
  };

  const refreshConnector = useCallback(async (connector: Connector) => {
    const user = getFirebaseAuth().currentUser;
    if (!user) return;
    setCheckingToolkit(connector.slug);
    try {
      const idToken = await user.getIdToken();
      const permissionResponse = await fetch(`https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/connectors/permissions?toolkit=${encodeURIComponent(connector.slug)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const permissionPayload = await permissionResponse.json().catch(() => ({})) as { accessMode?: "read_only" | "full_access" };
      setAccessModeByToolkit((current) => ({ ...current, [connector.slug]: permissionResponse.ok && permissionPayload.accessMode === "full_access" ? "full_access" : "read_only" }));
      const statusResponse = await fetch(`https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/connectors/status?toolkit=${encodeURIComponent(connector.slug)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const statusPayload = await statusResponse.json().catch(() => ({})) as { connected?: boolean; error?: string; accountName?: string | null };
      if (statusResponse.status === 503 || statusPayload.error === "connector_service_not_configured") {
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "setup-needed" }));
        return;
      }
      if (!statusResponse.ok) {
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "error" }));
        return;
      }
      if (statusPayload.connected !== true) {
        setAccountNameByToolkit((current) => { const next = { ...current }; delete next[connector.slug]; return next; });
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "not-connected" }));
        setToolsByToolkit((current) => ({ ...current, [connector.slug]: [] }));
        return;
      }
      setAccountNameByToolkit((current) => ({ ...current, [connector.slug]: String(statusPayload.accountName || "").slice(0, 100) }));
      const response = await fetch(`https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/connectors/tools?toolkit=${encodeURIComponent(connector.slug)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const payload = await response.json().catch(() => ({})) as { tools?: ConnectorTool[]; error?: string };
      if (response.ok && Array.isArray(payload.tools)) {
        setToolsByToolkit((current) => ({ ...current, [connector.slug]: payload.tools! }));
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "connected" }));
      } else if (response.status === 404 || payload.error === "connector_not_initialized") {
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "not-connected" }));
        setToolsByToolkit((current) => ({ ...current, [connector.slug]: [] }));
        setAccessModeByToolkit((current) => ({ ...current, [connector.slug]: "read_only" }));
      } else if (payload.error === "connector_service_not_configured") {
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "setup-needed" }));
      } else if (payload.error === "connector_needs_auth") {
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "needs-auth" }));
      } else {
        setStatusByToolkit((current) => ({ ...current, [connector.slug]: "error" }));
      }
    } catch {
      setStatusByToolkit((current) => ({ ...current, [connector.slug]: "error" }));
    } finally {
      setCheckingToolkit((current) => current === connector.slug ? null : current);
    }
  }, []);

  useEffect(() => {
    if (!getFirebaseAuth().currentUser) return;
    CONNECTORS.forEach((connector) => { void refreshConnector(connector); });
    let lastRefresh = 0;
    const refreshAfterReturn = () => {
      if (document.visibilityState === "hidden" || Date.now() - lastRefresh < 3000) return;
      lastRefresh = Date.now();
      CONNECTORS.forEach((connector) => { void refreshConnector(connector); });
    };
    window.addEventListener("pageshow", refreshAfterReturn);
    document.addEventListener("visibilitychange", refreshAfterReturn);
    return () => {
      window.removeEventListener("pageshow", refreshAfterReturn);
      document.removeEventListener("visibilitychange", refreshAfterReturn);
    };
  }, [refreshConnector]);

  const saveAccessMode = async (connector: Connector, accessMode: "read_only" | "full_access") => {
    const user = getFirebaseAuth().currentUser;
    if (!user) { setAccessSaveError("Sign in before changing connector permissions."); return; }
    setSavingAccessToolkit(connector.slug);
    setAccessSaveError(null);
    try {
      const idToken = await user.getIdToken();
      const response = await fetch("https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/connectors/permissions", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ toolkit: connector.slug, accessMode }),
      });
      const payload = await response.json().catch(() => ({})) as { accessMode?: string; error?: string };
      if (!response.ok || payload.accessMode !== accessMode) {
        throw new Error(payload.error === "connector_not_initialized" ? "Connect this account before changing its permissions." : "Could not save this permission choice. Please try again.");
      }
      setAccessModeByToolkit((current) => ({ ...current, [connector.slug]: accessMode }));
    } catch (error) {
      setAccessSaveError(error instanceof Error ? error.message : "Could not save connector permissions.");
    } finally {
      setSavingAccessToolkit((current) => current === connector.slug ? null : current);
    }
  };

  const connectSelected = async () => {
    if (!selected) return;
    const user = getFirebaseAuth().currentUser;
    if (!user) { setConnectionError("Sign in to BQ Sqwad AI before connecting a service."); return; }
    setConnecting(true);
    setConnectionError(null);
    try {
      // Refresh Firebase auth before starting provider OAuth to avoid stale-token 401s.
      const idToken = await user.getIdToken(true);
      const response = await fetch("https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/connectors/link", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ toolkit: selected.slug }),
      });
      const payload = await response.json().catch(() => ({})) as { redirectUrl?: string; redirect_url?: string; error?: string; stage?: string; providerStatus?: number; providerCode?: string; providerMessage?: string };
      const redirectRaw = extractComposioRedirect(payload);
      if (!response.ok || !redirectRaw) {
        console.warn("[Connectors] Authorization link request failed", {
          status: response.status,
          error: String(payload.error || "unknown").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60),
          providerStatus: Number(payload.providerStatus || 0) || undefined,
          providerCode: String(payload.providerCode || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60) || undefined,
        });
        const safeCode = String(payload.error || "connector_provider_rejected").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
        throw new Error(safeCode || "connector_provider_rejected");
      }
      // Only exact official Composio Connect Link hosts over HTTPS with a /link/ path.
      const check = validateComposioRedirect(redirectRaw);
      if (!check.ok) {
        // Show only the origin and path for support diagnostics. Never expose
        // query parameters, which may contain short-lived authorization data.
        let safeDestination = "unparseable destination";
        try {
          const diagnosticUrl = new URL(redirectRaw);
          safeDestination = diagnosticUrl.origin + diagnosticUrl.pathname.slice(0, 120);
        } catch {
          // Keep the generic diagnostic for malformed URLs.
        }
        throw new Error(check.reason === "invalid"
          ? "Composio returned an invalid authorization link (" + safeDestination + "). Please retry."
          : "Composio returned an authorization link outside the trusted Connect Link domains (" + safeDestination + "). The link was blocked for security; no account was connected. Please share this host/path with support.");
      }
      window.location.assign(check.url);
    } catch (error) {
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      console.warn("[Connectors] Authorization flow could not be started", {
        offline,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      const code = error instanceof Error ? error.message : "";
      setConnectionError(offline
        ? "You're offline. Reconnect to the internet and try again."
        : /trusted|invalid authorization link/i.test(code)
          ? "We couldn't verify the secure connection link. Please try again later."
          : code === "connector_service_not_configured"
            ? "Connector setup is not complete yet. Contact the BQ Sqwad AI administrator."
            : code === "connector_needs_auth"
              ? "Sign in to the provider and authorize this service to continue."
              : code.startsWith("connector_")
                ? "The connector provider could not start authorization. Please try again later."
                : "We couldn't connect this service right now. Check your internet connection and try again.");
    } finally {
      setConnecting(false);
    }
  };
  return (
    <section id="connectors" className="scroll-mt-6 space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-sm sm:p-7">
      <div className="flex items-start gap-3">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Plug className="size-6" />
        </div>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Connectors</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Connect your approved services through BQ Sqwad AI's secure Cloudflare backend. Composio provides the hosted authorization screen for this connection flow; seeing Composio during sign-in is expected and does not replace BQ Sqwad AI. Your Composio API key stays on the server, and each service is authorized separately.
          </p>
        </div>
      </div>
      <div className="space-y-3 rounded-2xl border border-border/70 bg-background/70 p-4">
        <div>
          <h3 className="font-semibold text-foreground">Connect a BQ account to an AI agent</h3>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            MCP endpoint: <code>https://bqsqwadai.com/mcp</code>. Generate a temporary Firebase sign-in token and configure your MCP client to send it as a Bearer token. It expires in about one hour; create a fresh one when needed. Never share it publicly.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Account authentication is enforced. The current MCP tool provides the public BQ catalog only; private chats, credits and business records are not exposed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={mcpTokenBusy} onClick={() => void generateMcpToken()} className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">
            {mcpTokenBusy ? "Generating…" : "Generate temporary connection token"}
          </button>
          {mcpToken && (
            <button type="button" onClick={() => void copyMcpToken()} className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground">
              <Copy className="size-4" /> Copy token
            </button>
          )}
        </div>
        {mcpToken && (
          <textarea readOnly value={mcpToken} rows={3} aria-label="Temporary MCP connection token" className="w-full rounded-xl border border-border bg-muted/30 p-3 font-mono text-xs text-foreground" />
        )}
        {connectionError && <p role="alert" className="text-sm text-destructive">{connectionError}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {CONNECTORS.map((connector) => (
          <div key={connector.slug} role="button" tabIndex={0} onClick={() => { setSelected(connector); setConnectionError(null); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(connector); setConnectionError(null); } }} className="flex min-w-0 w-full cursor-pointer items-start gap-3 rounded-2xl border border-border/70 bg-background/70 p-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <ConnectorLogo connector={connector} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-foreground">{connector.name}</div>
              <div className="mt-0.5 text-xs font-medium text-primary">{connector.category}</div>
              <p className="mt-2 text-sm leading-5 text-muted-foreground">{connector.description}</p>
              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                {checkingToolkit === connector.slug ? "Checking connection…" : statusByToolkit[connector.slug] === "connected" ? ("Connected" + (accountNameByToolkit[connector.slug] ? " · " + accountNameByToolkit[connector.slug] : "") + ((toolsByToolkit[connector.slug]?.length ?? 0) > 0 ? " · " + toolsByToolkit[connector.slug].length + " tools" : " · no tools returned")) : statusByToolkit[connector.slug] === "setup-needed" ? "Setup needed (admin)" : statusByToolkit[connector.slug] === "needs-auth" ? "Sign in to provider" : statusByToolkit[connector.slug] === "error" ? "Could not check connection" : "Not connected"}
              </span>
              {statusByToolkit[connector.slug] === "connected" && (
                <button type="button" onClick={(event) => { event.stopPropagation(); void refreshConnector(connector); }} className="mt-2 block text-xs font-semibold text-primary underline underline-offset-4">
                  Refresh available tools
                </button>
              )}
              {statusByToolkit[connector.slug] === "connected" && (
                <p className="mt-1 text-xs text-muted-foreground">{toolsByToolkit[connector.slug]?.length ?? 0} tools discovered</p>
              )}
            </div>
          </div>
        ))}
      </div>
      {selected && (
        <div role="dialog" aria-modal="true" aria-labelledby="connector-dialog-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setSelected(null)}>
          <div className="w-full max-w-lg space-y-4 rounded-3xl border border-border bg-card p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3"><ConnectorLogo connector={selected} /><div><h3 id="connector-dialog-title" className="text-xl font-semibold text-foreground">{selected.name}</h3><p className="text-sm text-muted-foreground">{selected.category}</p></div></div>
              <button type="button" aria-label="Close connector details" onClick={() => setSelected(null)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
            </div>
            <p className="text-sm leading-6 text-muted-foreground">{selected.description}</p>
            {!["Local device", "Bluetooth devices"].includes(selected.name) && (
              <div className="space-y-2 rounded-2xl border border-border p-4">
                <label htmlFor="connector-access-mode" className="block text-sm font-semibold text-foreground">Permission for {selected.name}</label>
                <select
                  id="connector-access-mode"
                  value={accessModeByToolkit[selected.slug] || "read_only"}
                  disabled={savingAccessToolkit === selected.slug || statusByToolkit[selected.slug] !== "connected"}
                  onChange={(event) => void saveAccessMode(selected, event.target.value === "full_access" ? "full_access" : "read_only")}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground disabled:opacity-60"
                >
                  <option value="read_only">Read-only — search and view information</option>
                  <option value="full_access">Full access — allow supported changes and actions</option>
                </select>
                <p className="text-xs leading-5 text-muted-foreground">
                  {statusByToolkit[selected.slug] !== "connected" ? "Connect this account first, then choose its permission level." : savingAccessToolkit === selected.slug ? "Saving permission…" : accessModeByToolkit[selected.slug] === "full_access" ? "BQ Sqwad AI may use supported actions for this service when you request them." : "BQ Sqwad AI can search and read this service, but cannot change its data."}
                </p>
                {accessSaveError && <p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{accessSaveError}</p>}
              </div>
            )}
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6 text-foreground">
              <strong>Secure account connection, provided with Composio.</strong> The sign-in page may show Composio branding because Composio securely handles the authorization handoff. You are connecting your selected account to BQ Sqwad AI, not handing control of BQ Sqwad AI to the provider. Choose the permissions carefully; you can cancel at any time.
            </div>
            {connectionError && <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700 dark:text-amber-300">{connectionError}</p>}
            {["Local device", "Bluetooth devices"].includes(selected.name) && <p className="text-sm text-muted-foreground">This device target uses Android permissions or pairing rather than a cloud account connection.</p>}
            <button type="button" disabled={connecting || ["Local device", "Bluetooth devices"].includes(selected.name)} onClick={() => void connectSelected()} className="w-full rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60">{connecting ? "Preparing secure connection…" : statusByToolkit[selected.slug] === "connected" ? "Reconnect account" : "Connect account"}</button>
            {statusByToolkit[selected.slug] === "connected" && <p className="text-center text-xs text-muted-foreground">Connected{accountNameByToolkit[selected.slug] ? " as " + accountNameByToolkit[selected.slug] : ""}. Reconnect to refresh the provider authorization, or use Refresh to reload available tools.</p>}
            {statusByToolkit[selected.slug] === "connected" && (
              <div className="max-h-52 space-y-2 overflow-y-auto rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">Available tools</p>
                  <button type="button" disabled={checkingToolkit === selected.slug} onClick={() => void refreshConnector(selected)} className="text-xs font-semibold text-primary underline disabled:opacity-50">Refresh</button>
                </div>
                {(toolsByToolkit[selected.slug] || []).length === 0 ? <p className="text-xs text-muted-foreground">No tools were returned for this connection.</p> : (toolsByToolkit[selected.slug] || []).map((tool) => (
                  <div key={tool.slug} className="rounded-lg bg-muted/50 p-2">
                    <p className="break-all text-xs font-semibold text-foreground">{tool.name}</p>
                    {tool.description && <p className="mt-1 text-xs leading-5 text-muted-foreground">{tool.description}</p>}
                  </div>
                ))}
                <p className="text-xs leading-5 text-muted-foreground">Tool discovery is enabled. This panel lists tools; it does not execute external actions.</p>
              </div>
            )}
            <button type="button" onClick={() => setSelected(null)} className="w-full rounded-xl border border-border px-4 py-3 font-semibold text-foreground">Close</button>
          </div>
        </div>
      )}
      <div className="flex items-start gap-2 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
        <p>For security, BQ Sqwad AI must request scoped authorization before accessing external accounts. Actions such as sending messages, deleting files or publishing content should require confirmation. Listing a service here does not mean it is connected.</p>
      </div>
    </section>
  );
}
