import { useCallback, useEffect, useState } from "react";
import { Activity, Loader2, RefreshCw, Save } from "lucide-react";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  getAiModelSettings,
  getAiProviderHealth,
  listOpenAiModels,
  saveAiModelSettings,
} from "@/lib/admin-extra.functions";

type Data = Awaited<ReturnType<typeof getAiProviderHealth>>;
type ModelSettings = Awaited<ReturnType<typeof getAiModelSettings>>;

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
      {data?.layers ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {Object.values(data.layers).map((layer) => (
            <div
              key={layer.label}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm"
            >
              <span className="font-medium">{layer.label}</span>
              <span className={layer.configured ? "text-emerald-400" : "text-red-400"}>
                {layer.configured ? "credential configured" : "not configured"}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      <AiModelSettings />
    </Section>
  );
}


/**
 * Model + credit-metering control. Admin-only: model ids and metering rates are
 * never exposed to normal users, and API keys are never read or shown here.
 */
function AiModelSettings() {
  const [config, setConfig] = useState<ModelSettings | null>(null);
  const [available, setAvailable] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      const idToken = await current.getIdToken();
      const [settings, models] = await Promise.all([
        getAiModelSettings({ data: { idToken } }),
        listOpenAiModels({ data: { idToken } }),
      ]);
      setConfig(settings);
      setAvailable(models.available);
      setStatus(models.error ?? null);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load model settings.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!config) return;
    setBusy(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      const saved = await saveAiModelSettings({
        data: {
          idToken: await current.getIdToken(),
          geminiChatModel: config.geminiChatModel,
          gatewayChatModel: config.gatewayChatModel,
          openaiDefaultModel: config.openaiDefaultModel,
          openaiStrongModel: config.openaiStrongModel,
          openaiExtremeModel: config.openaiExtremeModel,
          metering: config.metering,
        },
      });
      setConfig(saved);
      setStatus("Saved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  if (!config) {
    return (
      <p className="mt-8 text-sm text-muted-foreground">
        {busy ? "Loading model configuration…" : (status ?? "Model configuration unavailable.")}
      </p>
    );
  }

  const field = (
    label: string,
    key:
      | "geminiChatModel"
      | "gatewayChatModel"
      | "openaiDefaultModel"
      | "openaiStrongModel"
      | "openaiExtremeModel",
    hint: string,
  ) => (
    <div className="space-y-1">
      <Label htmlFor={key}>{label}</Label>
      <Input
        id={key}
        value={config[key]}
        onChange={(event) => setConfig({ ...config, [key]: event.target.value })}
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );

  type NumericMeterKey = Exclude<keyof ModelSettings["metering"], "modelMultipliers">;

  const meterField = (label: string, key: NumericMeterKey, step: string) => (
    <div className="space-y-1">
      <Label htmlFor={String(key)}>{label}</Label>
      <Input
        id={String(key)}
        type="number"
        step={step}
        value={config.metering[key] as number}
        onChange={(event) =>
          setConfig({
            ...config,
            metering: { ...config.metering, [key]: Number(event.target.value) || 0 },
          })
        }
      />
    </div>
  );

  const multiplierField = (label: string, key: string, hint: string) => (
    <div className="space-y-1">
      <Label htmlFor={`mul-${key}`}>{label}</Label>
      <Input
        id={`mul-${key}`}
        type="number"
        step="0.1"
        value={config.metering.modelMultipliers[key] ?? 1}
        onChange={(event) =>
          setConfig({
            ...config,
            metering: {
              ...config.metering,
              modelMultipliers: {
                ...config.metering.modelMultipliers,
                [key]: Number(event.target.value) || 0,
              },
            },
          })
        }
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );

  return (
    <div className="mt-8 space-y-6 rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div>
        <h3 className="font-medium">Model routing</h3>
        <p className="text-xs text-muted-foreground">
          OpenAI is the primary chat provider across every BQ Sqwad AI surface. Gemini is the
          phone/device-command receiver (torch, calls, maps, alarms) and the chat fallback. Routing
          is normal chat → default model, complex reasoning → stronger model, exceptionally hard
          tasks → maximum model. Ordinary messages are never upgraded.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("Gemini model (device commands + fallback)", "geminiChatModel", "Direct Gemini API model id.")}
        {field("Gateway model", "gatewayChatModel", "Model id used through the AI network.")}
        {field(
          "OpenAI default (cheapest suitable)",
          "openaiDefaultModel",
          "Used for normal conversations when OpenAI takes traffic.",
        )}
        {field(
          "OpenAI stronger model",
          "openaiStrongModel",
          "Only used when a request genuinely needs more reasoning.",
        )}
        {field(
          "OpenAI maximum model",
          "openaiExtremeModel",
          "Reserved for exceptionally difficult tasks only.",
        )}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">OpenAI model reference (internal provider costs; customer charges use credits)</h3>
          <button
            type="button"
            className="rounded-md border border-primary/40 px-3 py-1 text-xs text-primary hover:bg-primary/10"
            onClick={() =>
              setConfig({
                ...config,
                openaiDefaultModel: "gpt-5-nano",
                openaiStrongModel: "gpt-5.6-luna",
                openaiExtremeModel: "gpt-5.6-terra",
              })
            }
          >
            Save-money preset
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          Click a button to put that model in a slot, then press Deploy live — it is used by every chat within 5 seconds. Fast models answer quickest.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground">
              <tr className="text-left">
                <th className="py-1 pr-2">Model</th>
                <th className="pr-2">Input</th>
                <th className="pr-2">Output</th>
                <th className="pr-2">Quality</th>
                <th>Use as</th>
              </tr>
            </thead>
            <tbody>
              {MODEL_PRICES.map((m) => (
                <tr key={m.id} className="border-t border-white/10">
                  <td className="py-1 pr-2 font-mono">{m.id}</td>
                  <td className="pr-2">${m.input}</td>
                  <td className="pr-2">${m.output}</td>
                  <td className="pr-2">{m.quality}</td>
                  <td className="space-x-1 whitespace-nowrap">
                    {(
                      [
                        ["openaiDefaultModel", "Default"],
                        ["openaiStrongModel", "Strong"],
                        ["openaiExtremeModel", "Max"],
                      ] as const
                    ).map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        className={`rounded border px-1.5 py-0.5 ${config[k] === m.id ? "border-primary text-primary" : "border-white/15"}`}
                        onClick={() => setConfig({ ...config, [k]: m.id })}
                      >
                        {l}
                      </button>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <h3 className="font-medium">Credit metering</h3>
        <p className="text-xs text-muted-foreground">
          Credits are charged from the provider&apos;s real token usage. Fractional charges are
          allowed, so a short reply can cost 0.004 credits.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {meterField("Credits / input token", "creditsPerInputToken", "0.0000001")}
        {meterField("Credits / output token", "creditsPerOutputToken", "0.0000001")}
        {meterField("Credits / cached input token", "creditsPerCachedInputToken", "0.0000001")}
        {meterField("Minimum credits", "minimumCredits", "0.001")}
        {meterField("Fallback (no usage reported)", "fallbackCredits", "0.001")}
        {meterField("Decimal precision", "precision", "1")}
        {meterField("Conversion rate (global × )", "conversionRate", "0.05")}
        {meterField("Minimum balance", "minimumBalance", "0.1")}
        {meterField("Max request size (input tokens; hard cap 16,000)", "maxRequestTokens", "1000")}
        {meterField("Max output tokens per step (hard cap 2,048)", "maxOutputTokens", "128")}
        {meterField("Internal provider cost reference — input (USD / million tokens)", "usdPerMillionInputTokens", "0.01")}
        {meterField("Internal provider cost reference — output (USD / million tokens)", "usdPerMillionOutputTokens", "0.01")}
      </div>
      <div>
        <h3 className="font-medium">Model cost multipliers</h3>
        <p className="text-xs text-muted-foreground">
          Stronger models cost more per token at the provider, so they consume proportionally more
          credits. Keys are matched against the model id; the longest match wins.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {multiplierField("Luna (default)", "luna", "Baseline low-cost model.")}
        {multiplierField("Terra (stronger)", "terra", "Charged this many times the baseline.")}
        {multiplierField("Sol (maximum)", "sol", "Charged this many times the baseline.")}
        {multiplierField("Gemini fallback", "gemini", "Used only when OpenAI is unavailable.")}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => void save()} disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Deploy live
        </Button>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={busy}>
          Reload
        </Button>
        {status ? <span className="text-xs text-muted-foreground">{status}</span> : null}
      </div>
      {available.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">
            Verified model ids available to this API project ({available.length})
          </summary>
          <p className="mt-2 break-words">{available.join(", ")}</p>
        </details>
      ) : null}
    </div>
  );
}

/** Provider list prices (USD per 1M tokens), cheapest first. */
const MODEL_PRICES = [
  { id: "gpt-5-nano", input: 0.05, output: 0.4, quality: "Basic · fastest" },
  { id: "gpt-5.6-luna", input: 0.2, output: 1.2, quality: "Good · fast" },
  { id: "gpt-5-mini", input: 0.25, output: 2, quality: "Good" },
  { id: "gpt-5.4-mini", input: 0.75, output: 4.5, quality: "Very good" },
  { id: "gpt-5.6-terra", input: 2, output: 12, quality: "Strong" },
  { id: "gpt-5.6-sol", input: 4, output: 20, quality: "Top · expensive" },
];
