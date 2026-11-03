/**
 * Administrator: token & generation cost rules.
 *
 * Customer-facing AI prices are configured in credits per token or operation.
 * Provider cost data is optional internal telemetry and never sets customer charges.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminDeleteGenerationRule,
  adminDeleteTokenRule,
  adminListPricingRules,
  adminSaveGenerationRule,
  adminSaveTokenRule,
} from "@/lib/organization.functions";
import { creditsPerToken, cachedInputCreditsPerToken, outputCreditsPerToken, type GenerationRule, type TokenRule } from "@/lib/token-pricing";
import { OPENAI_MODEL_TOKEN_DEFAULTS_PER_MILLION } from "@/lib/provider-rate-defaults";

const BLANK_TOKEN: TokenRule = {
  id: "",
  model: "",
  provider: "openai",
  customerClass: "all",
  inputCreditsPerToken: 0,
  cachedInputCreditsPerToken: 0,
  outputCreditsPerToken: 0,
  minimumCredits: 0,
  status: "active",
  effectiveFrom: "",
  plans: [],
  features: ["chat"],
  version: 1,
  updatedAt: "",
};

const BLANK_GENERATION: GenerationRule = {
  id: "",
  operation: "",
  label: "",
  credits: 0,
  creditsPerUnit: 0,
  unit: "none",
  status: "active",
  version: 1,
  updatedAt: "",
};

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

export function AdminTokenPricing() {
  const [tokenRules, setTokenRules] = useState<TokenRule[]>([]);
  const [generationRules, setGenerationRules] = useState<GenerationRule[]>([]);
  const [tokenDraft, setTokenDraft] = useState<TokenRule>(BLANK_TOKEN);
  const [genDraft, setGenDraft] = useState<GenerationRule>(BLANK_GENERATION);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminListPricingRules({ data: { idToken: await idToken() } });
      setTokenRules(result.tokenRules);
      setGenerationRules(result.generationRules);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load cost rules.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      await load();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That change did not save.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      eyebrow="Monetization"
      title="Admin Live Credit Pricing"
      description="One live pricing control for customer token rates and generation operations. Enter the actual credit charge per input, cached-input and output token; no automatic markup is added to these configured rates. Saved rules are enforced by the shared billing backend."
    >
      <div className="space-y-6">
        <div className="panel space-y-4 p-5">
          <h3 className="font-semibold">{tokenDraft.id ? "Edit token rate" : "New token rate"}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              aria-label="Original provider model ID"
              value={tokenDraft.model}
              onChange={(e) => {
                const model = e.target.value.trim().toLowerCase();
                const defaults = tokenDraft.provider.toLowerCase() === "openai"
                  ? OPENAI_MODEL_TOKEN_DEFAULTS_PER_MILLION[model as keyof typeof OPENAI_MODEL_TOKEN_DEFAULTS_PER_MILLION]
                  : undefined;
                setTokenDraft((p) => ({
                  ...p,
                  model: e.target.value,
                  inputUsdPerMillion: defaults?.inputUsdPerMillion,
                  cachedInputUsdPerMillion: defaults?.cachedInputUsdPerMillion,
                  outputUsdPerMillion: defaults?.outputUsdPerMillion,
                }));
              }}
              placeholder="Original model ID: gpt-6-luna or gpt-5.6-luna"
            />
            <Input
              value={tokenDraft.provider}
              onChange={(e) => setTokenDraft((p) => ({ ...p, provider: e.target.value }))}
              placeholder="Provider (openai, lovable-gateway, google-gemini…)"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-xs"><span className="text-muted-foreground">Customer type</span>
              <select value={tokenDraft.customerClass ?? "all"} onChange={(e) => setTokenDraft((p) => ({ ...p, customerClass: e.target.value as TokenRule["customerClass"] }))} className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-sm">
                <option value="all">All customers (legacy/shared)</option>
                <option value="free">Free customers (no paid credits/subscription)</option>
                <option value="paid">Paid customers (purchased credits or active subscription)</option>
              </select>
            </label>
            <label className="text-xs"><span className="text-muted-foreground">Customer credits per input token</span><Input type="number" min={0} step="0.0000001" aria-label="inputCreditsPerToken" value={Number.isFinite(creditsPerToken(tokenDraft)) ? String(creditsPerToken(tokenDraft)) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, inputCreditsPerToken: e.target.value === "" ? Number.NaN : Number(e.target.value) }))} /></label>
            <label className="text-xs"><span className="text-muted-foreground">Customer credits per cached input token</span><Input type="number" min={0} step="0.0000000001" aria-label="cachedInputCreditsPerToken" value={Number.isFinite(cachedInputCreditsPerToken(tokenDraft)) ? String(cachedInputCreditsPerToken(tokenDraft)) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, cachedInputCreditsPerToken: e.target.value === "" ? Number.NaN : Number(e.target.value) }))} /></label>
            <label className="text-xs"><span className="text-muted-foreground">Customer credits per output token</span><Input type="number" min={0} step="0.0000000001" aria-label="outputCreditsPerToken" value={Number.isFinite(outputCreditsPerToken(tokenDraft)) ? String(outputCreditsPerToken(tokenDraft)) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, outputCreditsPerToken: e.target.value === "" ? Number.NaN : Number(e.target.value) }))} /></label>
          </div>
          <div className="space-y-2 rounded-lg border border-border p-3">
            <div className="text-xs font-semibold">OpenAI provider cost (USD per 1 million tokens)</div>
            <p className="text-xs text-muted-foreground">Internal spend reporting only. These values do not set customer credit charges. Selecting either BQ model fills its published reference rates; you can edit them here.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs"><span className="text-muted-foreground">Provider input USD / 1M</span><Input type="number" min={0} step="0.000001" aria-label="inputUsdPerMillion" value={typeof tokenDraft.inputUsdPerMillion === "number" ? String(tokenDraft.inputUsdPerMillion) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, inputUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) }))} /></label>
              <label className="text-xs"><span className="text-muted-foreground">Provider cached input USD / 1M</span><Input type="number" min={0} step="0.000001" aria-label="cachedInputUsdPerMillion" value={typeof tokenDraft.cachedInputUsdPerMillion === "number" ? String(tokenDraft.cachedInputUsdPerMillion) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, cachedInputUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) }))} /></label>
              <label className="text-xs"><span className="text-muted-foreground">Provider output USD / 1M</span><Input type="number" min={0} step="0.000001" aria-label="outputUsdPerMillion" value={typeof tokenDraft.outputUsdPerMillion === "number" ? String(tokenDraft.outputUsdPerMillion) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, outputUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) }))} /></label>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="text-muted-foreground">Status</span>
              <select
                value={tokenDraft.status}
                onChange={(e) =>
                  setTokenDraft((p) => ({ ...p, status: e.target.value as TokenRule["status"] }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <Input
              value={tokenDraft.features.join(", ")}
              onChange={(e) =>
                setTokenDraft((p) => ({
                  ...p,
                  features: e.target.value.split(",").map((f) => f.trim()).filter(Boolean),
                }))
              }
              placeholder="Features (blank = all)"
            />
            <Input
              value={tokenDraft.plans.join(", ")}
              onChange={(e) =>
                setTokenDraft((p) => ({
                  ...p,
                  plans: e.target.value.split(",").map((f) => f.trim()).filter(Boolean),
                }))
              }
              placeholder="Plan ids (blank = all)"
            />
          </div>
          <div className="flex gap-2">
            <Button
              className="gap-2"
              disabled={busy || tokenDraft.model.trim().length === 0 || ![tokenDraft.inputCreditsPerToken, tokenDraft.cachedInputCreditsPerToken, tokenDraft.outputCreditsPerToken].every((rate) => typeof rate === "number" && Number.isFinite(rate) && rate >= 0)}
              onClick={() => {
                const rates = [tokenDraft.inputCreditsPerToken, tokenDraft.cachedInputCreditsPerToken, tokenDraft.outputCreditsPerToken];
                if (rates.some((rate) => rate === 0) &&
                    !window.confirm("One or more token rates are zero. Confirm that this model rate is intentionally Free?")) return;
                void act(
                  async () =>
                    adminSaveTokenRule({
                      data: {
                        idToken: await idToken(),
                        rule: {
                          id: tokenDraft.id,
                          model: tokenDraft.model,
                          provider: tokenDraft.provider,
                          customerClass: tokenDraft.customerClass ?? "all",
                          inputCreditsPerToken: creditsPerToken(tokenDraft),
                          cachedInputCreditsPerToken: cachedInputCreditsPerToken(tokenDraft),
                          outputCreditsPerToken: outputCreditsPerToken(tokenDraft),
                          // Keep existing private provider-cost telemetry on edit, but do not expose it as a customer price.
                          ...(typeof tokenDraft.inputUsdPerMillion === "number" ? { inputUsdPerMillion: tokenDraft.inputUsdPerMillion } : {}),
                          ...(typeof tokenDraft.cachedInputUsdPerMillion === "number" ? { cachedInputUsdPerMillion: tokenDraft.cachedInputUsdPerMillion } : {}),
                          ...(typeof tokenDraft.outputUsdPerMillion === "number" ? { outputUsdPerMillion: tokenDraft.outputUsdPerMillion } : {}),
                          ...(typeof tokenDraft.inputImageUsdPerMillion === "number" ? { inputImageUsdPerMillion: tokenDraft.inputImageUsdPerMillion } : {}),
                          ...(typeof tokenDraft.outputImageUsdPerMillion === "number" ? { outputImageUsdPerMillion: tokenDraft.outputImageUsdPerMillion } : {}),
                          minimumCredits: Number(tokenDraft.minimumCredits),
                          status: tokenDraft.status,
                          effectiveFrom: tokenDraft.effectiveFrom,
                          plans: tokenDraft.plans,
                          features: tokenDraft.features,
                          version: tokenDraft.version,
                        },
                      },
                    }),
                  "Token rate saved.",
                ).then((saved) => { if (saved) setTokenDraft(BLANK_TOKEN); });
              }}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save rate
            </Button>
            {tokenDraft.id ? (
              <Button variant="silver" onClick={() => setTokenDraft(BLANK_TOKEN)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </div>

        <div className="panel p-5">
          <h3 className="font-semibold">Token rates</h3>
          {loading ? (
            <div className="mt-4 h-20 animate-pulse rounded-xl bg-card/40" />
          ) : tokenRules.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No provider rate is configured. Usage-priced chat and image requests cannot start until their model's rates are saved.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border/50 text-sm">
              {tokenRules.map((rule) => (
                <li key={rule.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex-1">
                    {rule.provider} · {rule.model} · {rule.customerClass ?? "all"}
                    <span className="block text-xs text-muted-foreground">
                      Customer credits per token: input {Number.isFinite(creditsPerToken(rule)) ? creditsPerToken(rule) : "not set"} · cached {Number.isFinite(cachedInputCreditsPerToken(rule)) ? cachedInputCreditsPerToken(rule) : "not set"} · output {Number.isFinite(outputCreditsPerToken(rule)) ? outputCreditsPerToken(rule) : "not set"} · v{rule.version}
                    </span>
                  </span>
                  <Badge variant={rule.priceConfigurationError ? "destructive" : rule.status === "active" ? "default" : "secondary"}>{rule.priceConfigurationError ? "missing prices" : rule.status}</Badge>
                  <Button size="sm" variant="silver" onClick={() => setTokenDraft(rule)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="silver"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        async () =>
                          adminDeleteTokenRule({ data: { idToken: await idToken(), ruleId: rule.id } }),
                        "Rate deleted.",
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Generation prices (credits)</h3>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setGenDraft({
                  ...BLANK_GENERATION,
                  operation: "web.search",
                  label: "Web search (Tavily)",
                  credits: 1.7,
                  unit: "none",
                })
              }
            >
              Price web search (Tavily)
            </Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "web.research", label: "Deep research (Tavily)", credits: 5 })}>Price deep research</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "live.voice", label: "Live voice", unit: "minute" })}>Price live voice</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "live.camera", label: "Live camera", unit: "minute" })}>Price live camera</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "speech.transcribe", label: "Transcription", unit: "minute" })}>Price transcription</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Set every customer price in credits. For live voice/camera/transcription use operation IDs live.voice, live.camera and speech.transcribe with unit Per minute (or Per second). Values support seven decimals; 0 makes an operation free.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={genDraft.operation}
              onChange={(e) => setGenDraft((p) => ({ ...p, operation: e.target.value }))}
              placeholder="Operation id (live.voice, live.camera, speech.transcribe…)"
            />
            <Input
              value={genDraft.label}
              onChange={(e) => setGenDraft((p) => ({ ...p, label: e.target.value }))}
              placeholder="Label shown in reports"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-xs">
              <span className="text-muted-foreground">Base credits</span>
              <Input
                type="number"
                min={0}
                step="0.0000000001"
                value={String(genDraft.credits)}
                onChange={(e) => setGenDraft((p) => ({ ...p, credits: Number(e.target.value) }))}
                className="mt-1"
              />
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Credits per unit</span>
              <Input
                type="number"
                min={0}
                step="0.0000000001"
                value={String(genDraft.creditsPerUnit)}
                onChange={(e) => setGenDraft((p) => ({ ...p, creditsPerUnit: Number(e.target.value) }))}
                className="mt-1"
              />
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Unit</span>
              <select
                value={genDraft.unit}
                onChange={(e) =>
                  setGenDraft((p) => ({ ...p, unit: e.target.value as GenerationRule["unit"] }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-sm"
              >
                <option value="none">None</option>
                <option value="second">Per second</option>
                <option value="minute">Per minute</option>
                <option value="page">Per page</option>
                <option value="image">Per image</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Status</span>
              <select
                value={genDraft.status}
                onChange={(e) =>
                  setGenDraft((p) => ({ ...p, status: e.target.value as GenerationRule["status"] }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
          <Button
            className="gap-2"
            disabled={busy || genDraft.operation.trim().length < 2}
            onClick={() =>
              void act(
                async () =>
                  adminSaveGenerationRule({
                    data: {
                      idToken: await idToken(),
                      rule: {
                        id: genDraft.id,
                        operation: genDraft.operation,
                        label: genDraft.label || genDraft.operation,
                        credits: Number(genDraft.credits),
                        creditsPerUnit: Number(genDraft.creditsPerUnit),
                        unit: genDraft.unit,
                        status: genDraft.status,
                        version: genDraft.version,
                      },
                    },
                  }),
                "Generation cost saved.",
              ).then((saved) => { if (saved) setGenDraft(BLANK_GENERATION); })
            }
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save cost
          </Button>

          {generationRules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No generation cost is configured yet, so those operations cannot be charged.
            </p>
          ) : (
            <ul className="divide-y divide-border/50 text-sm">
              {generationRules.map((rule) => (
                <li key={rule.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex-1">
                    {rule.label}
                    <span className="block text-xs text-muted-foreground">
                      {rule.operation} · {rule.credits} credits
                      {rule.creditsPerUnit ? ` + ${rule.creditsPerUnit} per ${rule.unit}` : ""} · v
                      {rule.version}
                    </span>
                  </span>
                  <Badge variant={rule.status === "active" ? "default" : "secondary"}>{rule.status}</Badge>
                  <Button size="sm" variant="silver" onClick={() => setGenDraft(rule)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="silver"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        async () =>
                          adminDeleteGenerationRule({
                            data: { idToken: await idToken(), ruleId: rule.id },
                          }),
                        "Cost deleted.",
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Section>
  );
}
