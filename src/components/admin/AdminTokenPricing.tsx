/**
 * Administrator: token & generation cost rules.
 *
 * Customer-facing AI prices are configured in credits per token or operation.
 * Provider cost data is optional internal telemetry and never sets customer charges.
 */
import { useCallback, useEffect, useRef, useState } from "react";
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

const BLANK_TOKEN: TokenRule = {
  id: "",
  model: "gpt-6-luna",
  provider: "openai",
  customerClass: "all",
  inputCreditsPerToken: 0,
  cachedInputCreditsPerToken: 0,
  outputCreditsPerToken: 0,
  minimumCredits: 0,
  inputUsdPerMillion: undefined,
  cachedInputUsdPerMillion: undefined,
  outputUsdPerMillion: undefined,
  inputAudioCreditsPerToken: 0,
  outputAudioCreditsPerToken: 0,
  inputImageCreditsPerToken: 0,
  outputImageCreditsPerToken: 0,
  inputAudioUsdPerMillion: undefined,
  outputAudioUsdPerMillion: undefined,
  inputImageUsdPerMillion: undefined,
  outputImageUsdPerMillion: undefined,
  status: "active",
  effectiveFrom: "",
  plans: [],
  features: [],
  version: 1,
  updatedAt: "",
};

const BLANK_GENERATION: GenerationRule = {
  id: "",
  operation: "",
  model: "*",
  label: "",
  credits: 0,
  creditsPerUnit: 0,
  unit: "none",
  status: "active",
  version: 1,
  updatedAt: "",
};

function DecimalRateInput({ value, onChange, ariaLabel }: { value: number; onChange: (value: number) => void; ariaLabel: string }) {
  const [text, setText] = useState(Number.isFinite(value) ? value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 15 }) : "");
  const lastValue = useRef(value);
  useEffect(() => {
    if (!Object.is(value, lastValue.current)) {
      lastValue.current = value;
      setText(Number.isFinite(value) ? value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 15 }) : "");
    }
  }, [value]);
  return <Input type="text" inputMode="decimal" autoComplete="off" maxLength={32} aria-label={ariaLabel} value={text} onChange={(event) => {
    const next = event.target.value;
    if (!/^\\d*(?:\\.\\d{0,15})?$/.test(next)) return;
    setText(next);
    const parsed = next === "" || next === "." ? 0 : Number(next);
    if (Number.isFinite(parsed)) { lastValue.current = parsed; onChange(parsed); }
  }} />;
}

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
      description="One live pricing control for customer text, cached-text, audio and image token rates, plus every generation operation. Enter the actual customer credit charge per token or generated unit. Saved rules are enforced by the shared billing backend."
    >
      <div className="space-y-6">
        <div className="panel space-y-4 p-5">
          <h3 className="font-semibold">{tokenDraft.id ? "Edit token rate" : "New token rate"}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <select aria-label="BQ model" value={tokenDraft.model || "gpt-6-luna"} onChange={(e) => setTokenDraft((p) => ({ ...p, model: e.target.value }))} className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm">
              <option value="gpt-6-luna">BQ-7-Star · gpt-6-luna</option>
              <option value="gpt-5.6-luna">BQ-Codron · gpt-5.6-luna</option>
            </select>
            <Input
              value={tokenDraft.provider}
              onChange={(e) => setTokenDraft((p) => ({ ...p, provider: e.target.value }))}
              placeholder="Provider ID for routing only (no API keys or provider setup)"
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
            <label className="text-xs"><span className="text-muted-foreground">Customer credits per input token</span><DecimalRateInput ariaLabel="inputCreditsPerToken" value={creditsPerToken(tokenDraft)} onChange={(value) => setTokenDraft((p) => ({ ...p, inputCreditsPerToken: value }))} /></label>
            <label className="text-xs"><span className="text-muted-foreground">Customer credits per cached input token</span><DecimalRateInput ariaLabel="cachedInputCreditsPerToken" value={cachedInputCreditsPerToken(tokenDraft)} onChange={(value) => setTokenDraft((p) => ({ ...p, cachedInputCreditsPerToken: value }))} /></label>
            <label className="text-xs"><span className="text-muted-foreground">Customer credits per output token</span><DecimalRateInput ariaLabel="outputCreditsPerToken" value={outputCreditsPerToken(tokenDraft)} onChange={(value) => setTokenDraft((p) => ({ ...p, outputCreditsPerToken: value }))} /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="text-muted-foreground">Provider cost USD per input token</span>
              <Input type="number" min={0} step="0.000001" value={Number.isFinite(tokenDraft.inputUsdPerMillion) ? String(Number(tokenDraft.inputUsdPerMillion) / 1_000_000) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, inputUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) * 1_000_000 }))} />
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Provider cost USD per cached input token</span>
              <Input type="number" min={0} step="0.000001" value={Number.isFinite(tokenDraft.cachedInputUsdPerMillion) ? String(Number(tokenDraft.cachedInputUsdPerMillion) / 1_000_000) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, cachedInputUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) * 1_000_000 }))} />
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Provider cost USD per output token</span>
              <Input type="number" min={0} step="0.000001" value={Number.isFinite(tokenDraft.outputUsdPerMillion) ? String(Number(tokenDraft.outputUsdPerMillion) / 1_000_000) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, outputUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) * 1_000_000 }))} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-xs"><span className="text-muted-foreground">Credits per input audio token</span>
              <Input type="number" min={0} step="0.0001" value={Number(tokenDraft.inputAudioCreditsPerToken || 0)} onChange={(e) => setTokenDraft((p) => ({ ...p, inputAudioCreditsPerToken: e.target.value === "" ? 0 : Number(e.target.value) }))} />
            </label>
            <label className="block text-xs"><span className="text-muted-foreground">Credits per output audio token</span>
              <Input type="number" min={0} step="0.0001" value={Number(tokenDraft.outputAudioCreditsPerToken || 0)} onChange={(e) => setTokenDraft((p) => ({ ...p, outputAudioCreditsPerToken: e.target.value === "" ? 0 : Number(e.target.value) }))} />
            </label>
            <label className="block text-xs"><span className="text-muted-foreground">Credits per input image token</span>
              <Input type="number" min={0} step="0.0001" value={Number(tokenDraft.inputImageCreditsPerToken || 0)} onChange={(e) => setTokenDraft((p) => ({ ...p, inputImageCreditsPerToken: e.target.value === "" ? 0 : Number(e.target.value) }))} />
            </label>
            <label className="block text-xs"><span className="text-muted-foreground">Credits per output image token</span>
              <Input type="number" min={0} step="0.0001" value={Number(tokenDraft.outputImageCreditsPerToken || 0)} onChange={(e) => setTokenDraft((p) => ({ ...p, outputImageCreditsPerToken: e.target.value === "" ? 0 : Number(e.target.value) }))} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs"><span className="text-muted-foreground">Provider input audio USD per token</span>
              <Input type="number" min={0} step="0.000001" value={Number.isFinite(tokenDraft.inputAudioUsdPerMillion) ? String(Number(tokenDraft.inputAudioUsdPerMillion) / 1_000_000) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, inputAudioUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) * 1_000_000 }))} />
            </label>
            <label className="block text-xs"><span className="text-muted-foreground">Provider output audio USD per token</span>
              <Input type="number" min={0} step="0.000001" value={Number.isFinite(tokenDraft.outputAudioUsdPerMillion) ? String(Number(tokenDraft.outputAudioUsdPerMillion) / 1_000_000) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, outputAudioUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) * 1_000_000 }))} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs"><span className="text-muted-foreground">Provider input image USD per token</span>
              <Input type="number" min={0} step="0.000001" value={Number.isFinite(tokenDraft.inputImageUsdPerMillion) ? String(Number(tokenDraft.inputImageUsdPerMillion) / 1_000_000) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, inputImageUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) * 1_000_000 }))} />
            </label>
            <label className="block text-xs"><span className="text-muted-foreground">Provider output image USD per token</span>
              <Input type="number" min={0} step="0.000001" value={Number.isFinite(tokenDraft.outputImageUsdPerMillion) ? String(Number(tokenDraft.outputImageUsdPerMillion) / 1_000_000) : ""} onChange={(e) => setTokenDraft((p) => ({ ...p, outputImageUsdPerMillion: e.target.value === "" ? undefined : Number(e.target.value) * 1_000_000 }))} />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">Provider USD rates are internal cost telemetry. Customer deductions use the three customer-credit rates above, converted to per-token rates for exact usage settlement.</p>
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
                          ...(typeof tokenDraft.inputUsdPerMillion === "number" ? { inputUsdPerMillion: tokenDraft.inputUsdPerMillion } : {}),
                          ...(typeof tokenDraft.cachedInputUsdPerMillion === "number" ? { cachedInputUsdPerMillion: tokenDraft.cachedInputUsdPerMillion } : {}),
                          ...(typeof tokenDraft.outputUsdPerMillion === "number" ? { outputUsdPerMillion: tokenDraft.outputUsdPerMillion } : {}),
                          inputAudioCreditsPerToken: Number(tokenDraft.inputAudioCreditsPerToken || 0),
                          outputAudioCreditsPerToken: Number(tokenDraft.outputAudioCreditsPerToken || 0),
                          inputImageCreditsPerToken: Number(tokenDraft.inputImageCreditsPerToken || 0),
                          outputImageCreditsPerToken: Number(tokenDraft.outputImageCreditsPerToken || 0),
                          ...(typeof tokenDraft.inputAudioUsdPerMillion === "number" ? { inputAudioUsdPerMillion: tokenDraft.inputAudioUsdPerMillion } : {}),
                          ...(typeof tokenDraft.outputAudioUsdPerMillion === "number" ? { outputAudioUsdPerMillion: tokenDraft.outputAudioUsdPerMillion } : {}),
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
          <h3 className="font-semibold">Model token rates</h3>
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
            <h3 className="font-semibold">Feature and generation prices (credits)</h3>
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
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "live.voice", label: "Live voice", unit: "second" })}>Price live voice</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "live.camera", label: "Live camera", unit: "second" })}>Price live camera</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "speech.transcribe", label: "Transcription", unit: "second" })}>Price transcription</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "image.generate", label: "Image generation", credits: 1.5 })}>Price image generation</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "image.edit", label: "Image editing", credits: 1.5 })}>Price image editing</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "chat.background_upload", label: "Chat background upload", credits: 2 })}>Price background upload</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "team.member_message", label: "Team member message", credits: 0 })}>Price team message</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.pdf", label: "PDF generation" })}>Price PDF generation</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.docx", label: "Word document generation" })}>Price Word (DOCX)</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.xlsx", label: "Excel workbook generation" })}>Price Excel (XLSX)</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.csv", label: "CSV spreadsheet generation" })}>Price CSV</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.txt", label: "Text file generation" })}>Price TXT</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.md", label: "Markdown file generation" })}>Price Markdown</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.html", label: "HTML file generation" })}>Price HTML</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.json", label: "JSON file generation" })}>Price JSON</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "file.code", label: "Code file generation" })}>Price code files</Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "video.generate", label: "Video generation" })}>Price video generation</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Set every customer price directly in credits. Token fields are entered per token. Live voice, live camera, transcription and real-time sessions are configured per second. File formats can be priced per file or page; video and music can be priced per second. Choose BQ-7-Star or BQ-Codron separately so each model has independent rates. Zero is a valid free price.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              value={genDraft.operation}
              onChange={(e) => setGenDraft((p) => ({ ...p, operation: e.target.value }))}
              placeholder="Operation ID (or feature.<capability> for other fixed features)"
            />
            <select value={genDraft.model || "*"} onChange={(e) => setGenDraft((p) => ({ ...p, model: e.target.value }))} className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm" aria-label="Model-specific generation price"><option value="*">Shared / all models</option><option value="gpt-6-luna">BQ-7-Star</option><option value="gpt-5.6-luna">BQ-Codron</option></select>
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
                        model: genDraft.model || "*",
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
                      {rule.operation} · {rule.model === "gpt-5.6-luna" ? "BQ-Codron" : rule.model === "gpt-6-luna" ? "BQ-7-Star" : "Shared"} · {rule.credits} credits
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
