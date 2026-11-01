/** End-to-end Business AI playbook console (agents, integrations, runs). */
import { useCallback, useEffect, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { BusinessPlanCards } from "@/components/business/BusinessPlanCards";

type Playbook = { id: string; title: string; summary: string; steps: string[] };
type Agent = { id: string; name: string; enabled: boolean; modelKey: string };
type Integration = { id: string; label: string; active: boolean; apiKeyFingerprint: string };
type Run = { id: string; playbookId: string; status: string; chatSafeMessage: string; verificationUrl?: string };

async function token(): Promise<string> {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Sign in required");
  return u.getIdToken();
}

export function BusinessPlaybookConsole({ workspaceId = "default" }: { workspaceId?: string }) {
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [agentName, setAgentName] = useState("Care agent");
  const [lastRun, setLastRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const t = await token();
      const res = await fetch(`/api/native/business-playbooks?workspaceId=${encodeURIComponent(workspaceId)}`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Load failed");
      setPlaybooks(data.playbooks || []);
      setAgents(data.agents || []);
      setIntegrations(data.integrations || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Load failed");
    }
  }, [workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const t = await token();
      const res = await fetch("/api/native/business-playbooks", {
        method: "POST",
        headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, ...body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      await load();
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
      return null;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Business AI — customer care</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Agents, mock bank integration, and secure playbooks. OTP, BVN and NIN never appear in chat.
        </p>
      </div>

      <BusinessPlanCards />

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <section className="rounded-2xl border p-5">
        <h2 className="font-medium">1. Agent</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            className="rounded-md border bg-background px-3 py-2 text-sm"
            value={agentName}
            onChange={(e) => setAgentName(e.target.value)}
            placeholder="Agent name"
          />
          <Button
            disabled={busy}
            onClick={() => void post({ action: "save_agent", name: agentName, modelKey: "bq-7-star" })}
          >
            Save agent
          </Button>
        </div>
        <ul className="mt-3 space-y-1 text-sm">
          {agents.map((a) => (
            <li key={a.id}>
              {a.name} · {a.modelKey} · {a.enabled ? "on" : "off"}
            </li>
          ))}
          {!agents.length ? <li className="text-muted-foreground">No agents yet.</li> : null}
        </ul>
      </section>

      <section className="rounded-2xl border p-5">
        <h2 className="font-medium">2. Mock bank integration</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void post({ action: "connect_mock_bank", apiKey: "mock-live-key" })}>
            Connect mock bank
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void post({ action: "set_integration_active", integrationId: "mock_bank", active: false })}
          >
            Deactivate
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void post({ action: "set_integration_active", integrationId: "mock_bank", active: true })}
          >
            Reactivate
          </Button>
        </div>
        <ul className="mt-3 space-y-1 text-sm">
          {integrations.map((i) => (
            <li key={i.id}>
              {i.label} · {i.active ? "active" : "deactivated"} · key {i.apiKeyFingerprint}
            </li>
          ))}
          {!integrations.length ? <li className="text-muted-foreground">Not connected.</li> : null}
        </ul>
      </section>

      <section className="rounded-2xl border p-5">
        <h2 className="font-medium">3. Playbooks</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {playbooks.map((p) => (
            <div key={p.id} className="flex flex-col rounded-xl border p-4">
              <h3 className="font-medium">{p.title}</h3>
              <p className="mt-1 flex-1 text-xs text-muted-foreground">{p.summary}</p>
              <ol className="mt-2 list-decimal pl-4 text-xs text-muted-foreground">
                {p.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <Button
                className="mt-3"
                disabled={busy}
                onClick={async () => {
                  const data = await post({
                    action: "start_playbook",
                    playbookId: p.id,
                    agentId: agents[0]?.id || "default",
                  });
                  if (data?.run) setLastRun(data.run);
                }}
              >
                Run
              </Button>
            </div>
          ))}
        </div>
        {lastRun ? (
          <div className="mt-4 rounded-lg bg-muted/50 p-4 text-sm">
            <p className="font-medium">Last run · {lastRun.status}</p>
            <p className="mt-1">{lastRun.chatSafeMessage}</p>
            {lastRun.verificationUrl ? (
              <p className="mt-2 break-all text-xs text-primary">{lastRun.verificationUrl}</p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
