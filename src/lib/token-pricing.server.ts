/**
 * Token & generation cost engine — server only.
 *
 * The backend is the only place a charge is ever calculated. Administrators
 * configure rules at runtime. Customer billing uses configured credit rates;
 * if a provider/model has never had a rule, the shared input/cached/output
 * credit rates are used as the fallback. Provider USD costs never determine
 * customer credits, and an explicitly saved disabled rule is respected.
 */
import { adminDeleteDoc, adminListDocs, adminSetDoc } from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";
import type { ChargeBreakdown, GenerationRule, TokenRule } from "@/lib/token-pricing";
import { DEFAULT_SEARCH_CREDITS } from "@/lib/usage-billing-policy";
import { tokenRates } from "@/lib/provider-rate-defaults";

type Row = Record<string, unknown>;
const str = (v: unknown, f = "") => (v === undefined || v === null ? f : String(v));
const num = (v: unknown, f = 0) => (Number.isFinite(Number(v)) ? Number(v) : f);
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)) : []);
const now = () => new Date().toISOString();

export class PricingUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingUnavailableError";
  }
}

function toTokenRule(row: Row): TokenRule {
  return {
    ...tokenRates(row),
    id: str(row.id),
    model: str(row.model, "*"),
    provider: str(row.provider),
    inputCreditsPer1k: num(row.inputCreditsPer1k, 0.03),
    cachedInputCreditsPer1k: num(row.cachedInputCreditsPer1k, 0.003),
    outputCreditsPer1k: num(row.outputCreditsPer1k, 0.24),
    inputUsdPerMillion: typeof row.inputUsdPerMillion === "number" ? row.inputUsdPerMillion : undefined,
    outputUsdPerMillion: typeof row.outputUsdPerMillion === "number" ? row.outputUsdPerMillion : undefined,
    cachedInputUsdPerMillion: typeof row.cachedInputUsdPerMillion === "number" ? row.cachedInputUsdPerMillion : undefined,
    inputImageUsdPerMillion: typeof row.inputImageUsdPerMillion === "number" ? row.inputImageUsdPerMillion : undefined,
    outputImageUsdPerMillion: typeof row.outputImageUsdPerMillion === "number" ? row.outputImageUsdPerMillion : undefined,
    minimumCredits: num(row.minimumCredits),
    status: (str(row.status, "inactive") as TokenRule["status"]) ?? "inactive",
    effectiveFrom: str(row.effectiveFrom),
    plans: list(row.plans),
    features: list(row.features),
    version: num(row.version, 1),
    updatedAt: str(row.updatedAt),
  };
}

function toGenerationRule(row: Row): GenerationRule {
  return {
    id: str(row.id),
    operation: str(row.operation),
    label: str(row.label),
    credits: num(row.credits),
    creditsPerUnit: num(row.creditsPerUnit),
    unit: (str(row.unit, "none") as GenerationRule["unit"]) ?? "none",
    status: (str(row.status, "inactive") as GenerationRule["status"]) ?? "inactive",
    version: num(row.version, 1),
    updatedAt: str(row.updatedAt),
  };
}

export async function listTokenRules(): Promise<TokenRule[]> {
  return (await adminListDocs("tokenPricingRules")).map(toTokenRule).sort((a, b) =>
    `${a.provider}${a.model}`.localeCompare(`${b.provider}${b.model}`),
  );
}

export async function saveTokenRule(rule: TokenRule): Promise<TokenRule> {
  // The admin form edits USD-per-million values. They are the source of truth
  // for this form, so overwrite any older derived per-token mirrors on save.
  // Otherwise an old inputUsdPerToken value can silently override a newly
  // configured inputUsdPerMillion rate in the Worker.
  const derivedRates = tokenRates(rule);
  const rates: typeof derivedRates = {
    ...derivedRates,
    ...(typeof rule.inputUsdPerMillion === "number" ? { inputUsdPerToken: rule.inputUsdPerMillion / 1_000_000 } : {}),
    ...(typeof rule.outputUsdPerMillion === "number" ? { outputUsdPerToken: rule.outputUsdPerMillion / 1_000_000 } : {}),
    ...(typeof rule.cachedInputUsdPerMillion === "number" ? { cachedInputUsdPerToken: rule.cachedInputUsdPerMillion / 1_000_000 } : {}),
    ...(typeof rule.inputImageUsdPerMillion === "number" ? { inputImageUsdPerToken: rule.inputImageUsdPerMillion / 1_000_000 } : {}),
    ...(typeof rule.outputImageUsdPerMillion === "number" ? { outputImageUsdPerToken: rule.outputImageUsdPerMillion / 1_000_000 } : {}),
  };
  if (rule.status === "active" && (rates.inputUsdPerToken === undefined || rates.outputUsdPerToken === undefined)) {
    throw new PricingUnavailableError("Active provider rates require both text input and output USD costs.");
  }
  for (const value of [...Object.values(rates), rule.inputUsdPerMillion, rule.outputUsdPerMillion, rule.cachedInputUsdPerMillion, rule.inputImageUsdPerMillion, rule.outputImageUsdPerMillion]) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new PricingUnavailableError("Provider costs must be finite and non-negative.");
  }
  const id = rule.id || newId();
  const record: TokenRule = {
    ...rule,
    ...rates,
    id,
    version: Math.max(1, rule.version) + (rule.id ? 1 : 0),
    effectiveFrom: rule.effectiveFrom || now(),
    updatedAt: now(),
  };
  await adminSetDoc(`tokenPricingRules/${id}`, record as never);
  return record;
}

export const deleteTokenRule = (id: string) => adminDeleteDoc(`tokenPricingRules/${id}`);

export async function listGenerationRules(): Promise<GenerationRule[]> {
  return (await adminListDocs("generationCostRules"))
    .map(toGenerationRule)
    .sort((a, b) => a.operation.localeCompare(b.operation));
}

export async function saveGenerationRule(rule: GenerationRule): Promise<GenerationRule> {
  const id = rule.id || newId();
  const record: GenerationRule = {
    ...rule,
    id,
    version: Math.max(1, rule.version) + (rule.id ? 1 : 0),
    updatedAt: now(),
  };
  await adminSetDoc(`generationCostRules/${id}`, record as never);
  return record;
}

export const deleteGenerationRule = (id: string) => adminDeleteDoc(`generationCostRules/${id}`);

/** Most specific active rule wins: exact model over provider wildcard. */
export async function resolveTokenRule(input: {
  model: string;
  provider: string;
  feature?: string;
  planId?: string | null;
}): Promise<TokenRule | null> {
  const rules = (await listTokenRules()).filter((rule) => {
    if (rule.status !== "active") return false;
    if (rule.provider && rule.provider !== input.provider) return false;
    if (rule.model !== "*" && rule.model !== input.model) return false;
    if (rule.features.length > 0 && (!input.feature || !rule.features.includes(input.feature))) return false;
    if (rule.plans.length > 0 && (!input.planId || !rule.plans.includes(input.planId))) return false;
    if (rule.effectiveFrom && new Date(rule.effectiveFrom).getTime() > Date.now()) return false;
    return true;
  });
  const matched = rules.sort((a, b) => (a.model === "*" ? 1 : 0) - (b.model === "*" ? 1 : 0))[0];
  if (matched) return matched;
  // Use the shared customer-credit token defaults when a provider/model has
  // never had a pricing rule. Provider USD costs, markup and USD-per-credit are
  // deliberately excluded from customer billing. A saved disabled/scoped rule
  // must never be silently replaced by this fallback.
  const all = await listTokenRules();
  const hasMatchingConfiguredRule = all.some((r) =>
    r.provider === input.provider && (r.model === "*" || r.model === input.model),
  );
  if (!hasMatchingConfiguredRule) {
    const providerKey = input.provider.replace(/[^a-z0-9-]/gi, "-").toLowerCase() || "default";
    return {
      id: `${providerKey}-token-reference`,
      provider: input.provider,
      model: "*",
      status: "active",
      inputCreditsPer1k: 0.03,
      cachedInputCreditsPer1k: 0.003,
      outputCreditsPer1k: 0.24,
      minimumCredits: 0,
      effectiveFrom: "",
      plans: [],
      features: [],
      version: 1,
      updatedAt: "",
    };
  }
  return null;
}

/**
 * Prices measured usage. `inputTokens`/`outputTokens` must come from the
 * provider's own usage report — never from a client estimate.
 */
export async function chargeForTokens(input: {
  model: string;
  provider: string;
  feature: string;
  planId?: string | null;
  inputTokens: number;
  outputTokens: number;
}): Promise<ChargeBreakdown> {
  const { priceProviderTokens } = await import("@/lib/usage-billing.server");
  const measured = await priceProviderTokens({ ...input, planId: input.planId ?? undefined });
  return {
    credits: measured.credits,
    ruleId: measured.ruleVersion.split(":v")[0],
    ruleVersion: measured.ruleVersion,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    model: input.model,
    provider: input.provider,
  };
}

/** Price for a non-token generation. Throws when no active rule exists. */
export async function chargeForGeneration(operation: string, units = 0): Promise<{
  credits: number;
  ruleVersion: string;
}> {
  const rules = await listGenerationRules();
  const rule = rules.find((r) => r.operation === operation && r.status === "active");
  if (!rule) {
    // A saved inactive rule disables the operation; defaults never override it.
    if (!rules.some((r) => r.operation === operation) && (operation === "web.search" || operation === "web.research")) {
      return { credits: DEFAULT_SEARCH_CREDITS[operation], ruleVersion: "search-default:v2" };
    }
    throw new PricingUnavailableError(
      `No active cost is configured for "${operation}", so it cannot be charged.`,
    );
  }
  const credits = Number((rule.credits + rule.creditsPerUnit * Math.max(0, units)).toFixed(5));
  return { credits, ruleVersion: `${rule.id}:v${rule.version}` };
}
