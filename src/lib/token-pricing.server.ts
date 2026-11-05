/**
 * Token & generation cost engine — server only.
 *
 * The backend is the only place a charge is ever calculated. Administrators
 * configure rules at runtime. Customer billing uses configured credit rates.
 * Provider USD costs are optional internal telemetry and never determine
 * customer credits. Missing customer rates must fail closed.
 */
import { adminDeleteDoc, adminGetDoc, adminListDocs, adminSetDoc } from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";
import { creditsPerToken, cachedInputCreditsPerToken, outputCreditsPerToken, type ChargeBreakdown, type GenerationRule, type TokenRule } from "@/lib/token-pricing";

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
  const ratesOk = [creditsPerToken(row), cachedInputCreditsPerToken(row), outputCreditsPerToken(row)].every(
    (rate) => Number.isFinite(rate) && rate >= 0,
  );
  return {
    id: str(row.id),
    model: str(row.model, "*"),
    provider: str(row.provider),
    customerClass: (str(row.customerClass, "all") as TokenRule["customerClass"]) ?? "all",
    inputCreditsPerToken: creditsPerToken(row),
    inputCreditsPer1k: creditsPerToken(row) * 1000,
    cachedInputCreditsPerToken: cachedInputCreditsPerToken(row),
    cachedInputCreditsPer1k: cachedInputCreditsPerToken(row) * 1000,
    outputCreditsPerToken: outputCreditsPerToken(row),
    outputCreditsPer1k: outputCreditsPerToken(row) * 1000,
    priceConfigurationError: !ratesOk,
    inputAudioCreditsPerToken:
      typeof row.inputAudioCreditsPerToken === "number" ? row.inputAudioCreditsPerToken : undefined,
    cachedInputAudioCreditsPerToken:
      typeof row.cachedInputAudioCreditsPerToken === "number" ? row.cachedInputAudioCreditsPerToken : undefined,
    outputAudioCreditsPerToken:
      typeof row.outputAudioCreditsPerToken === "number" ? row.outputAudioCreditsPerToken : undefined,
    inputImageCreditsPerToken:
      typeof row.inputImageCreditsPerToken === "number" ? row.inputImageCreditsPerToken : undefined,
    cachedInputImageCreditsPerToken:
      typeof row.cachedInputImageCreditsPerToken === "number" ? row.cachedInputImageCreditsPerToken : undefined,
    outputImageCreditsPerToken:
      typeof row.outputImageCreditsPerToken === "number" ? row.outputImageCreditsPerToken : undefined,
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
    model: str(row.model, "*"),
    label: str(row.label),
    credits: num(row.credits),
    creditsPerUnit: num(row.creditsPerUnit),
    unit: (str(row.unit, "none") as GenerationRule["unit"]) ?? "none",
    status: (str(row.status, "inactive") as GenerationRule["status"]) ?? "inactive",
    version: num(row.version, 1),
    updatedAt: str(row.updatedAt),
  };
}


const TOKEN_CREDIT_DEFAULTS = [
  { id: "default-openai-gpt-6-luna", model: "gpt-6-luna", inputCreditsPerToken: 0.000005833333333333333, cachedInputCreditsPerToken: 0.0000005833333333333333, outputCreditsPerToken: 0.000029166666666666667 },
  { id: "default-openai-gpt-5-6-luna", model: "gpt-5.6-luna", inputCreditsPerToken: 0.000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0.00007 },
  { id: "default-openai-gpt-image-2-5-sunburst", model: "gpt-image-2.5-sunburst", inputCreditsPerToken: 0.0002916666666666667, cachedInputCreditsPerToken: 0.00007291666666666667, outputCreditsPerToken: 0, inputImageCreditsPerToken: 0.00046666666666666666, cachedInputImageCreditsPerToken: 0.00011666666666666667, outputImageCreditsPerToken: 0.00175 },
  { id: "default-openai-gpt-realtime-2-1-mini", model: "gpt-realtime-2.1-mini", inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.0000035, outputCreditsPerToken: 0.00014, inputAudioCreditsPerToken: 0.0005833333333333334, cachedInputAudioCreditsPerToken: 0.0000175, outputAudioCreditsPerToken: 0.0011666666666666668, inputImageCreditsPerToken: 0.00004666666666666667, cachedInputImageCreditsPerToken: 0.000004666666666666667 },
  { id: "default-openai-gpt-image-1-mini", model: "gpt-image-1-mini", inputCreditsPerToken: 0.00011666666666666667, cachedInputCreditsPerToken: 0.000011666666666666668, outputCreditsPerToken: 0.00046666666666666666, inputImageCreditsPerToken: 0.00014583333333333335, cachedInputImageCreditsPerToken: 0.000014583333333333333, outputImageCreditsPerToken: 0.00046666666666666666 },
  { id: "default-openai-gpt-4o-mini-transcribe", model: "gpt-4o-mini-transcribe", inputCreditsPerToken: 0, cachedInputCreditsPerToken: 0, outputCreditsPerToken: 0.0002916666666666667, inputAudioCreditsPerToken: 0.00007291666666666667 },
  { id: "default-openai-gpt-4o-mini-tts", model: "gpt-4o-mini-tts", inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.000035, outputCreditsPerToken: 0, outputAudioCreditsPerToken: 0.0007 },
  { id: "default-openai-text-embedding-3-small", model: "text-embedding-3-small", inputCreditsPerToken: 0.0000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0 },
  { id: "default-openai-omni-moderation-latest", model: "omni-moderation-latest", inputCreditsPerToken: 0.00001, cachedInputCreditsPerToken: 0.00001, outputCreditsPerToken: 0 }
] as const;

async function ensureMainChatTokenDefaults(): Promise<void> {
  const markerPath = "adminAdvancedOptions/bq_token_credit_pricing_defaults_v5";
  const marker = await adminGetDoc(markerPath).catch(() => null);
  if (marker?.applied === true && Number(marker.version) >= 5) return;
  const existing = await adminListDocs("tokenPricingRules");
  for (const defaults of TOKEN_CREDIT_DEFAULTS) {
    const existingRule = existing.find(row =>
      String(row.provider || "").toLowerCase() === "openai" &&
      String(row.model || "").toLowerCase() === defaults.model &&
      String(row.customerClass || "all").toLowerCase() === "all"
    );
    const id = String(existingRule?.id || defaults.id);
    const record = {
      ...(existingRule || {}),
      ...defaults,
      id, provider: "openai", model: defaults.model, customerClass: "all", status: "active",
      inputCreditsPer1k: defaults.inputCreditsPerToken * 1000,
      cachedInputCreditsPer1k: defaults.cachedInputCreditsPerToken * 1000,
      outputCreditsPer1k: defaults.outputCreditsPerToken * 1000,
      minimumCredits: 0, plans: [], features: [], effectiveFrom: now(),
      version: Math.max(5, Number(existingRule?.version || 0) + 1),
      seededDefaultVersion: 5, updatedAt: now(),
    };
    await adminSetDoc(`tokenPricingRules/${id}`, record as never);
  }
  await adminSetDoc(markerPath, { applied: true, version: 5, source: "BQ customer credit defaults", updatedAt: now() } as never);
}

export async function listTokenRules(): Promise<TokenRule[]> {
  await ensureMainChatTokenDefaults();
  return (await adminListDocs("tokenPricingRules")).map(toTokenRule).sort((a, b) =>
    `${a.provider}${a.model}`.localeCompare(`${b.provider}${b.model}`),
  );
}

export async function saveTokenRule(rule: TokenRule): Promise<TokenRule> {
  const rates = [
    creditsPerToken(rule), cachedInputCreditsPerToken(rule), outputCreditsPerToken(rule),
    Number(rule.inputAudioCreditsPerToken ?? 0), Number(rule.cachedInputAudioCreditsPerToken ?? 0),
    Number(rule.outputAudioCreditsPerToken ?? 0), Number(rule.inputImageCreditsPerToken ?? 0),
    Number(rule.cachedInputImageCreditsPerToken ?? 0), Number(rule.outputImageCreditsPerToken ?? 0),
  ];
  if (rates.some(value => !Number.isFinite(value) || value < 0)) {
    throw new PricingUnavailableError("BQ credit prices must be finite and non-negative.");
  }
  const id = rule.id || newId();
  const record: TokenRule = {
    ...rule,
    inputCreditsPerToken: creditsPerToken(rule),
    inputCreditsPer1k: creditsPerToken(rule) * 1000,
    cachedInputCreditsPerToken: cachedInputCreditsPerToken(rule),
    cachedInputCreditsPer1k: cachedInputCreditsPerToken(rule) * 1000,
    outputCreditsPerToken: outputCreditsPerToken(rule),
    outputCreditsPer1k: outputCreditsPerToken(rule) * 1000,
    id, version: Math.max(1, rule.version) + (rule.id ? 1 : 0),
    effectiveFrom: rule.effectiveFrom || now(), updatedAt: now(),
  };
  await adminSetDoc(`tokenPricingRules/${id}`, record as never);
  const normalizedModel = String(record.model || "").trim().toLowerCase();
  const modelKey = normalizedModel === "gpt-6-luna" ? "bq-7-star"
    : normalizedModel === "gpt-5.6-luna" ? "bq-codron" : "";
  if (modelKey && record.provider.toLowerCase() === "openai") {
    const catalogPath = `aiModelCatalog/${modelKey}`;
    const catalog = await adminGetDoc(catalogPath);
    if (catalog) await adminSetDoc(catalogPath, {
      ...catalog,
      pricing: {
        inputCreditsPerToken: String(record.inputCreditsPerToken),
        cachedInputCreditsPerToken: String(record.cachedInputCreditsPerToken),
        outputCreditsPerToken: String(record.outputCreditsPerToken),
      },
      updatedAt: new Date().toISOString(),
    } as never);
  }
  return toTokenRule(record as unknown as Row);
}

export async function listGenerationRules(): Promise<GenerationRule[]> {
  await ensureDefaultGenerationRules();
  await ensureDeepResearchPrice();
  await ensureImageGenerationTierRules();
  return (await adminListDocs("generationCostRules"))
    .map(toGenerationRule)
    .sort((a, b) => a.operation.localeCompare(b.operation));
}

const GENERATION_CAPABILITY_ALIASES: Record<string, string> = {
  "web.research": "deep_research",
  "image.generate": "image_generation",
  "image.edit": "image_edit",
  "chat.background_upload": "chat_background_upload",
  "team.member_message": "team_member_message",
  "video.generate": "video_generation",
  "file.pdf": "pdf",
  "file.docx": "file_docx",
  "file.xlsx": "file_xlsx",
  "file.csv": "file_csv",
  "file.txt": "file_txt",
  "file.md": "file_md",
  "file.html": "file_html",
  "file.json": "file_json",
  "file.code": "file_code",
  "file.xml": "file_xml",
  "file.yaml": "file_yaml",
};

export async function saveGenerationRule(rule: GenerationRule): Promise<GenerationRule> {
  const id = rule.id || newId();
  const record: GenerationRule = {
    ...rule,
    id,
    version: Math.max(1, rule.version) + (rule.id ? 1 : 0),
    updatedAt: now(),
  };
  await adminSetDoc(`generationCostRules/${id}`, record as never);

  // Keep legacy capability consumers (Worker, Android and older website
  // handlers) synchronized with the canonical Admin Live Credit Pricing rule.
  // Only fixed-price rules are mirrored; unit-priced live services use their
  // measured duration settlement path instead.
  if (record.unit === "none" && (!record.model || record.model === "*")) {
    const mapped = GENERATION_CAPABILITY_ALIASES[record.operation] ||
      (record.operation.startsWith("feature.") ? record.operation.slice("feature.".length) : "");
    const capability = String(mapped || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 100);
    if (capability) {
      await adminSetDoc(`adminAdvancedOptions/capability_${capability}`, {
        name: capability,
        creditCost: record.credits,
        pricingRuleId: id,
        pricingRuleVersion: record.version,
        updatedAt: record.updatedAt,
      } as never);
    }
  }
  return record;
}

export const deleteGenerationRule = (id: string) => adminDeleteDoc(`generationCostRules/${id}`);

/** Most specific active rule wins: exact model over provider wildcard. */
export async function resolveTokenRule(input: {
  model: string;
  provider: string;
  feature?: string;
  planId?: string | null;
  customerClass?: "free" | "paid";
}): Promise<TokenRule | null> {
  const rules = (await listTokenRules()).filter((rule) => {
    if (rule.status !== "active") return false;
    if (
      ![creditsPerToken(rule), cachedInputCreditsPerToken(rule), outputCreditsPerToken(rule)].every(
        (rate) => Number.isFinite(rate) && rate >= 0,
      )
    ) {
      return false;
    }
    if (rule.provider && rule.provider !== input.provider) return false;
    if (rule.customerClass && rule.customerClass !== "all" && rule.customerClass !== (input.customerClass ?? "paid")) return false;
    if (rule.model !== "*" && rule.model !== input.model) return false;
    if (rule.features.length > 0 && (!input.feature || !rule.features.includes(input.feature))) {
      return false;
    }
    if (rule.plans.length > 0 && (!input.planId || !rule.plans.includes(input.planId))) return false;
    if (rule.effectiveFrom && new Date(rule.effectiveFrom).getTime() > Date.now()) return false;
    return true;
  });
  const matched = rules.sort((a, b) =>
    ((a.model === "*" ? 1 : 0) - (b.model === "*" ? 1 : 0)) ||
    ((a.customerClass === "all" || !a.customerClass ? 1 : 0) - (b.customerClass === "all" || !b.customerClass ? 1 : 0))
  )[0];
  if (matched) return matched;
  return null;
}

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

export async function chargeForGeneration(
  operation: string,
  units = 0,
  model = "*",
): Promise<{ credits: number; ruleVersion: string }> {
  const rules = await listGenerationRules();
  const requestedModel = String(model || "*").trim().toLowerCase();
  const candidates = rules.filter((r) =>
    String(r.operation || "").trim().toLowerCase() === String(operation || "").trim().toLowerCase() &&
    r.status === "active" &&
    (requestedModel === "*"
      ? (!r.model || String(r.model).trim() === "*")
      : (!r.model || String(r.model).trim() === "*" || String(r.model).trim().toLowerCase() === requestedModel))
  );
  // Exact BQ model pricing always wins over the shared fallback, regardless
  // of Firestore/list ordering. Version breaks ties between rules of equal specificity.
  const rule = candidates.sort((a, b) => {
    const aExact = requestedModel !== "*" && String(a.model || "*").trim().toLowerCase() === requestedModel ? 1 : 0;
    const bExact = requestedModel !== "*" && String(b.model || "*").trim().toLowerCase() === requestedModel ? 1 : 0;
    return (bExact - aExact) || (Number(b.version || 0) - Number(a.version || 0));
  })[0];
  if (!rule) {
    throw new PricingUnavailableError(
      `No active cost is configured for "${operation}", so it cannot be charged. Configure it in Admin Live Credit Pricing.`,
    );
  }
  const credits = Number((rule.credits + rule.creditsPerUnit * Math.max(0, units)).toFixed(7));
  return { credits, ruleVersion: `${rule.id}:v${rule.version}` };
}
