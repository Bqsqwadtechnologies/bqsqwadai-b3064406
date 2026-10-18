/**
 * Administrator: token & generation cost rules.
 *
 * The backend prices every AI operation from these records: credits per 1,000
 * input/output tokens per model, and a fixed (optionally per-unit) cost for each
 * non-token generation. When no active rule matches an operation the backend
 * refuses to invent a charge and records the usage as unpriced instead — so an
 * empty list here means nothing is being charged, not that a default applies.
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
  adminSaveUsageBillingPolicy,
} from "@/lib/organization.functions";
import type { GenerationRule, TokenRule } from "@/lib/token-pricing";
import type { UsageBillingPolicy } from "@/lib/usage-billing";
import { DEFAULT_USAGE_POLICY } from "@/lib/usage-billing-policy";

const BLANK_TOKEN: TokenRule = {
  id: "",
  model: "",
  provider: "openai",
  inputCreditsPer1k: 0,
  outputCreditsPer1k: 0,
  minimumCredits: 0,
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
  const [policy, setPolicy] = useState<UsageBillingPolicy | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminListPricingRules({ data: { idToken: await idToken() } });
      setTokenRules(result.tokenRules);
      setGenerationRules(result.generationRules);
      setPolicy(result.usagePolicy);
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That change did not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      eyebrow="Monetization"
      title="Token & generation costs"
      description="Set exactly what each model and each generation type costs. The backend measures real usage and charges from these rules only."
    >
      <div className="space-y-6">
        {policy ? <div className="panel space-y-4 p-5">
          <h3 className="font-semibold">Private usage billing</h3>
          <Button variant="outline" disabled={busy} onClick={() => setPolicy({ ...policy, ...DEFAULT_USAGE_POLICY, version: policy.version, usdPerCredit: policy.usdPerCredit ?? DEFAULT_USAGE_POLICY.usdPerCredit })}>Use 600% markup · no extra fee</Button>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs">Profit markup (%)<Input aria-label="Profit markup percentage" type="number" min={0} value={policy.markupPercent} onChange={(e) => setPolicy({ ...policy, markupPercent: Number(e.target.value) })} /></label>
            <label className="text-xs">Additional fee (%)<Input aria-label="Additional fee percentage" type="number" min={0} value={policy.feePercent} onChange={(e) => setPolicy({ ...policy, feePercent: Number(e.target.value) })} /></label>
            <label className="text-xs">Current USD value per credit<Input aria-label="USD value per credit" type="number" min={0} step="0.00001" value={policy.usdPerCredit ?? ""} onChange={(e) => setPolicy({ ...policy, usdPerCredit: e.target.value ? Number(e.target.value) : null })} /></label>
          </div>
          <p className="text-sm text-muted-foreground">Provider cost × {(1 + policy.markupPercent / 100).toFixed(2)} × {(1 + policy.feePercent / 100).toFixed(2)}. Provider rates are separate. Only explicitly plan-included features are exempt.</p>
          <Button disabled={busy || !policy.usdPerCredit} onClick={() => { const usdPerCredit = policy.usdPerCredit; if (!usdPerCredit) return; void act(async () => adminSaveUsageBillingPolicy({ data: { idToken: await idToken(), policy: { markupPercent: policy.markupPercent, feePercent: policy.feePercent, usdPerCredit } } }), "Usage billing saved."); }}><Save className="mr-2 size-4" />Save usage billing</Button>
        </div> : null}
        <div className="panel space-y-4 p-5">
          <h3 className="font-semibold">{tokenDraft.id ? "Edit token rate" : "New token rate"}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={tokenDraft.model}
              onChange={(e) => setTokenDraft((p) => ({ ...p, model: e.target.value }))}
              placeholder="Model id, or * for every model of this provider"
            />
            <Input
              value={tokenDraft.provider}
              onChange={(e) => setTokenDraft((p) => ({ ...p, provider: e.target.value }))}
              placeholder="Provider (openai, lovable-gateway, google-gemini…)"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["inputUsdPerMillion", "outputUsdPerMillion", "cachedInputUsdPerMillion", "inputImageUsdPerMillion", "outputImageUsdPerMillion"] as const).map((field) => <label key={field} className="text-xs"><span className="text-muted-foreground">Provider USD / million {field === "inputUsdPerMillion" ? "text input" : field === "outputUsdPerMillion" ? "text output" : field === "cachedInputUsdPerMillion" ? "cached input" : field === "inputImageUsdPerMillion" ? "image input" : "image output"} tokens</span><Input type="number" min={0} step="0.00001" aria-label={field} value={tokenDraft[field] ?? ""} onChange={(e) => setTokenDraft({ ...tokenDraft, [field]: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>)}
            <label className="block text-xs">
              <span className="text-muted-foreground">Credits per 1,000 input tokens</span>
              <Input
                type="number"
                min={0}
                step="0.00001"
                value={String(tokenDraft.inputCreditsPer1k)}
                onChange={(e) =>
                  setTokenDraft((p) => ({ ...p, inputCreditsPer1k: Number(e.target.value) }))
                }
                className="mt-1"
              />
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Credits per 1,000 output tokens</span>
              <Input
                type="number"
                min={0}
                step="0.00001"
                value={String(tokenDraft.outputCreditsPer1k)}
                onChange={(e) =>
                  setTokenDraft((p) => ({ ...p, outputCreditsPer1k: Number(e.target.value) }))
                }
                className="mt-1"
              />
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Minimum charge per operation</span>
              <Input
                type="number"
                min={0}
                step="0.00001"
                value={String(tokenDraft.minimumCredits)}
                onChange={(e) =>
                  setTokenDraft((p) => ({ ...p, minimumCredits: Number(e.target.value) }))
                }
                className="mt-1"
              />
            </label>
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
              disabled={busy || tokenDraft.model.trim().length === 0}
              onClick={() =>
                void act(
                  async () =>
                    adminSaveTokenRule({
                      data: {
                        idToken: await idToken(),
                        rule: {
                          id: tokenDraft.id,
                          model: tokenDraft.model,
                          provider: tokenDraft.provider,
                          inputCreditsPer1k: Number(tokenDraft.inputCreditsPer1k),
                          outputCreditsPer1k: Number(tokenDraft.outputCreditsPer1k),
                          inputUsdPerMillion: tokenDraft.inputUsdPerMillion,
                          outputUsdPerMillion: tokenDraft.outputUsdPerMillion,
                          cachedInputUsdPerMillion: tokenDraft.cachedInputUsdPerMillion,
                          inputImageUsdPerMillion: tokenDraft.inputImageUsdPerMillion,
                          outputImageUsdPerMillion: tokenDraft.outputImageUsdPerMillion,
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
                ).then(() => setTokenDraft(BLANK_TOKEN))
              }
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
              No token rate is configured, so token usage is recorded but not charged.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border/50 text-sm">
              {tokenRules.map((rule) => (
                <li key={rule.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex-1">
                    {rule.provider} · {rule.model}
                    <span className="block text-xs text-muted-foreground">
                      in {rule.inputCreditsPer1k}/1k · out {rule.outputCreditsPer1k}/1k · min{" "}
                      {rule.minimumCredits} · v{rule.version}
                    </span>
                  </span>
                  <Badge variant={rule.status === "active" ? "default" : "secondary"}>{rule.status}</Badge>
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
            <h3 className="font-semibold">Generation costs</h3>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setGenDraft((p) => ({
                  ...p,
                  operation: "web.search",
                  label: "Web search (Tavily)",
                  credits: 1.7,
                  unit: "none",
                }))
              }
            >
              Price web search (Tavily)
            </Button>
            <Button size="sm" variant="outline" onClick={() => setGenDraft({ ...BLANK_GENERATION, operation: "web.research", label: "Deep research (Tavily)", credits: 5 })}>Price deep research</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Any cost from 0.00000 upward is allowed. 0 makes the operation free.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={genDraft.operation}
              onChange={(e) => setGenDraft((p) => ({ ...p, operation: e.target.value }))}
              placeholder="Operation id (image.generate, video.render, speech.transcribe…)"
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
                step="0.00001"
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
                step="0.00001"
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
              ).then(() => setGenDraft(BLANK_GENERATION))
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
