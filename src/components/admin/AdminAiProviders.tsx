import { useCallback, useEffect, useState } from "react";
import { Activity, Loader2, RefreshCw } from "lucide-react";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import { getAiProviderHealth } from "@/lib/admin-extra.functions";

type Data = Awaited<ReturnType<typeof getAiProviderHealth>>;

const LABELS: Record<string, string> = {
  "lovable-gateway": "Primary AI network",
  "google-gemini": "Direct Gemini key",
  openai: "OpenAI fallback",
};

const STATE_STYLES: Record<string, string> = {
  healthy: "text-emerald-400",
  degraded: "text-amber-400",
  rate_limited: "text-amber-400",
  unavailable: "text-red-400",
  authentication_error: "text-red-400",
};

/** Provider router diagnostics. Keys are never read or displayed here. */
export function AdminAiProviders() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      setData(await getAiProviderHealth({ data: { idToken: await current.getIdToken() } }));
      setDenied(null);
    } catch (error) {
      setDenied(error instanceof Error ? error.message : "Access denied");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Section
      title="AI provider health"
      description="Live routing state for the AI provider chain: status, latency, success rate and cooldowns."
    >
      <div className="mb-4 flex items-center gap-3">
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          {loading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          Refresh
        </Button>
        {data ? (
          <span className="text-xs text-muted-foreground">Checked {data.checkedAt}</span>
        ) : null}
      </div>
      {denied ? <p className="text-sm text-red-400">{denied}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data?.providers ?? []).map((provider) => (
          <div
            key={provider.provider}
            className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium">{LABELS[provider.provider] ?? provider.provider}</span>
              <Activity className={`h-4 w-4 ${STATE_STYLES[provider.state] ?? ""}`} />
            </div>
            <dl className="mt-3 space-y-1 text-sm text-muted-foreground">
              <div className="flex justify-between">
                <dt>Status</dt>
                <dd className={STATE_STYLES[provider.state] ?? ""}>
                  {provider.configured ? provider.state : "not configured"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Avg latency to first token</dt>
                <dd>{provider.averageLatencyMs === null ? "—" : `${provider.averageLatencyMs} ms`}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Success / failure</dt>
                <dd>
                  {provider.successes} / {provider.failures}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Success rate</dt>
                <dd>{provider.successRate === null ? "—" : `${provider.successRate}%`}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Cooldown</dt>
                <dd>
                  {provider.cooldownSecondsRemaining > 0
                    ? `${provider.cooldownSecondsRemaining}s left`
                    : "none"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Last failure</dt>
                <dd>{provider.lastFailureKind ?? "—"}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </Section>
  );
}
