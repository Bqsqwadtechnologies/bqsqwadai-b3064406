/**
 * Token & generation cost engine — server only.
 *
 * The backend is the only place a charge is ever calculated. Administrators
 * configure rules at runtime. Customer billing uses configured credit rates.
 * All configured customer prices are final BQ credits. Missing rates fail closed.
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
  const ratesOk = [creditsPerToken(row), cachedInputCreditsPerToken(row), outputCreditsPerToken(row), Number(row.reasoningCreditsPerToken ?? outputCreditsPerToken(row))].every(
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
    reasoningCreditsPerToken: num(row.reasoningCreditsPerToken, outputCreditsPerToken(row)),
    liveVoiceReasoningCreditsPerToken: typeof row.liveVoiceReasoningCreditsPerToken === "number" ? row.liveVoiceReasoningCreditsPerToken : undefined,
    liveCameraReasoningCreditsPerToken: typeof row.liveCameraReasoningCreditsPerToken === "number" ? row.liveCameraReasoningCreditsPerToken : undefined,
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
  { id: "default-openai-gpt-6-luna", model: "gpt-6-luna", inputCreditsPerToken: 0.000005833333333333333, cachedInputCreditsPerToken: 0.0000005833333333333333, outputCreditsPerToken: 0.000029166666666666667, reasoningCreditsPerToken: 0.000029166666666666667 },
  { id: "default-openai-gpt-5-6-luna", model: "gpt-5.6-luna", inputCreditsPerToken: 0.000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0.00007, reasoningCreditsPerToken: 0.00007 },
  { id: "default-openai-gpt-image-2-5-sunburst", model: "gpt-image-2.5-sunburst", inputCreditsPerToken: 0.0002916666666666667, cachedInputCreditsPerToken: 0.00007291666666666667, outputCreditsPerToken: 0, reasoningCreditsPerToken: 0, inputImageCreditsPerToken: 0.00046666666666666666, cachedInputImageCreditsPerToken: 0.00011666666666666667, outputImageCreditsPerToken: 0.00175 },
  { id: "default-openai-gpt-realtime-2-1-mini", model: "gpt-realtime-2.1-mini", inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.0000035, outputCreditsPerToken: 0.00014, reasoningCreditsPerToken: 0.0002, liveVoiceReasoningCreditsPerToken: 0.0002, liveCameraReasoningCreditsPerToken: 0.0006, inputAudioCreditsPerToken: 0.0005833333333333334, cachedInputAudioCreditsPerToken: 0.0000175, outputAudioCreditsPerToken: 0.0011666666666666668, inputImageCreditsPerToken: 0.00004666666666666667, cachedInputImageCreditsPerToken: 0.000004666666666666667 },
  { id: "default-openai-gpt-image-1-mini", model: "gpt-image-1-mini", inputCreditsPerToken: 0.00011666666666666667, cachedInputCreditsPerToken: 0.000011666666666666668, outputCreditsPerToken: 0.00046666666666666666, reasoningCreditsPerToken: 0.00046666666666666666, inputImageCreditsPerToken: 0.00014583333333333335, cachedInputImageCreditsPerToken: 0.000014583333333333333, outputImageCreditsPerToken: 0.00046666666666666666 },
  { id: "default-openai-gpt-4o-mini-transcribe", model: "gpt-4o-mini-transcribe", inputCreditsPerToken: 0, cachedInputCreditsPerToken: 0, outputCreditsPerToken: 0.0002916666666666667, reasoningCreditsPerToken: 0.0002916666666666667, inputAudioCreditsPerToken: 0.00007291666666666667 },
  { id: "default-openai-gpt-4o-mini-tts", model: "gpt-4o-mini-tts", inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.000035, outputCreditsPerToken: 0, reasoningCreditsPerToken: 0, outputAudioCreditsPerToken: 0.0007 },
  { id: "default-openai-text-embedding-3-small", model: "text-embedding-3-small", inputCreditsPerToken: 0.0000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0, reasoningCreditsPerToken: 0 },
  { id: "default-openai-omni-moderation-latest", model: "omni-moderation-latest", inputCreditsPerToken: 0.00001, cachedInputCreditsPerToken: 0.00001, outputCreditsPerToken: 0 }
] as const;

async function stripLegacyPricingFieldsOnce(): Promise<void> {
  const markerPath = "adminAdvancedOptions/bq_strip_provider_usd_v2";
  const marker = await adminGetDoc(markerPath).catch(() => null);
  if (marker?.applied === true) return;
  const fieldPattern = /UsdPer(Million|Token)/i;
  for (const collection of ["tokenPricingRules", "generationCostRules"]) {
    const rows = await adminListDocs(collection);
    for (const row of rows) {
      if (!Object.keys(row).some(key => fieldPattern.test(key))) continue;
      const id = String(row.id || String(row.__name || "").split("/").pop() || "");
      if (!id) continue;
      const clean = Object.fromEntries(Object.entries(row).filter(([key]) => !fieldPattern.test(key) && key !== "__name"));
      await adminSetDoc(`${collection}/${id}`, clean as never, false);
    }
  }
  await adminSetDoc(markerPath, { applied: true, version: 1, updatedAt: now() } as never);
}

async function ensureMainChatTokenDefaults(): Promise<void> {
  await stripLegacyPricingFieldsOnce();
  const markerPath = "adminAdvancedOptions/bq_token_credit_pricing_defaults_v8";
  const marker = await adminGetDoc(markerPath).catch(() => null);
  if (marker?.applied === true && Number(marker.version) >= 8) return;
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
      version: Math.max(8, Number(existingRule?.version || 0) + 1),
      seededDefaultVersion: 8, updatedAt: now(),
    };
    await adminSetDoc(`tokenPricingRules/${id}`, record as never);
  }
  await adminSetDoc(markerPath, { applied: true, version: 8, source: "BQ customer credit defaults", updatedAt: now() } as never);
}

export async function listTokenRules(): Promise<TokenRule[]> {
  await ensureMainChatTokenDefaults();
  return (await adminListDocs("tokenPricingRules")).map(toTokenRule).sort((a, b) =>
    `${a.provider}${a.model}`.localeCompare(`${b.provider}${b.model}`),
  );
}

export async function saveTokenRule(rule: TokenRule): Promise<TokenRule> {
  const rates = [
    creditsPerToken(rule), cachedInputCreditsPerToken(rule), outputCreditsPerToken(rule), Number(rule.reasoningCreditsPerToken ?? outputCreditsPerToken(rule)),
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
    reasoningCreditsPerToken: Number(rule.reasoningCreditsPerToken ?? outputCreditsPerToken(rule)),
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
        reasoningCreditsPerToken: String(record.reasoningCreditsPerToken),
      },
      updatedAt: new Date().toISOString(),
    } as never);
  }
  return toTokenRule(record as unknown as Row);
}

const DEFAULT_GENERATION_RULES: Array<{
  operation: string; label: string; credits: number; creditsPerUnit: number; unit: GenerationRule["unit"];
}> = [
  {
    "operation": "image.generate",
    "label": "Image generation",
    "credits": 0,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "image.edit",
    "label": "Image editing uses image generation quality tiers",
    "credits": 0,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "video.generate",
    "label": "Video generation",
    "credits": 0,
    "creditsPerUnit": 87.573,
    "unit": "second"
  },
  {
    "operation": "music.generate",
    "label": "Music generation",
    "credits": 0,
    "creditsPerUnit": 1.5,
    "unit": "second"
  },
  {
    "operation": "music.render",
    "label": "Music rendering",
    "credits": 0,
    "creditsPerUnit": 0.3,
    "unit": "second"
  },
  {
    "operation": "file.pdf",
    "label": "PDF files",
    "credits": 0,
    "creditsPerUnit": 0.3,
    "unit": "page"
  },
  {
    "operation": "file.docx",
    "label": "Word (DOCX)",
    "credits": 0,
    "creditsPerUnit": 0.3,
    "unit": "page"
  },
  {
    "operation": "file.xlsx",
    "label": "Excel (XLSX)",
    "credits": 0,
    "creditsPerUnit": 0.45,
    "unit": "page"
  },
  {
    "operation": "file.csv",
    "label": "CSV",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "file.txt",
    "label": "Text (TXT)",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "file.md",
    "label": "Markdown (MD)",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "file.html",
    "label": "HTML",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "file.json",
    "label": "JSON",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "file.code",
    "label": "Code files",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "file.xml",
    "label": "XML",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "file.yaml",
    "label": "YAML",
    "credits": 0.15,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "web.search",
    "label": "Tavily web search · per returned website",
    "credits": 0,
    "creditsPerUnit": 0.2,
    "unit": "page"
  },
  {
    "operation": "web.research",
    "label": "Deep research",
    "credits": 7,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "live.voice",
    "label": "Live voice",
    "credits": 0,
    "creditsPerUnit": 0.045,
    "unit": "second"
  },
  {
    "operation": "live.camera",
    "label": "Live camera / screen",
    "credits": 0,
    "creditsPerUnit": 0.09,
    "unit": "second"
  },
  {
    "operation": "speech.transcribe",
    "label": "Transcription",
    "credits": 0,
    "creditsPerUnit": 0.0204337,
    "unit": "second"
  },
  {
    "operation": "speech.synthesize",
    "label": "Text to speech",
    "credits": 0,
    "creditsPerUnit": 0.0145833,
    "unit": "second"
  },
  {
    "operation": "chat.background_upload",
    "label": "Chat background upload",
    "credits": 2,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "team.member_message",
    "label": "Team member message",
    "credits": 0,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "feature.connector_action",
    "label": "Connector action · per call",
    "credits": 0.4,
    "creditsPerUnit": 0,
    "unit": "none"
  },
  {
    "operation": "resume.generate",
    "label": "Resume generation",
    "credits": 0.75,
    "creditsPerUnit": 0,
    "unit": "none"
  }
];

const PRICING_DEFAULTS_MARKER = "adminAdvancedOptions/bq_live_credit_pricing_defaults_v5";
const CAPABILITY_SYNC_MARKER = "adminAdvancedOptions/bq_generation_capability_sync_v1";
const PRESERVE_EXISTING_DEFAULTS = new Set(["image.generate"]);

async function ensureDefaultGenerationRules(): Promise<void> {
  const marker = await adminGetDoc(PRICING_DEFAULTS_MARKER);
  const capabilityMarker = await adminGetDoc(CAPABILITY_SYNC_MARKER);
  const existingRows = await adminListDocs("generationCostRules");
  if (marker?.applied === true && Number(marker.version) >= 5) {
    if (capabilityMarker?.applied !== true) {
      await syncFixedGenerationCapabilityPrices(existingRows);
      await adminSetDoc(CAPABILITY_SYNC_MARKER, { applied: true, version: 1, updatedAt: now() } as never);
    }
    return;
  }
  for (const defaults of DEFAULT_GENERATION_RULES) {
    const wildcard = existingRows.find((row) =>
      String(row.operation || "").trim().toLowerCase() === defaults.operation &&
      (!row.model || String(row.model).trim() === "*"),
    );
    if (wildcard && PRESERVE_EXISTING_DEFAULTS.has(defaults.operation)) continue;

    const id = String(wildcard?.id || String(wildcard?.__name || "").split("/").pop() || "default-" + defaults.operation.replace(/[^a-z0-9-]/g, "-"));
    await adminSetDoc(`generationCostRules/${id}`, {
      ...(wildcard || {}),
      id,
      operation: defaults.operation,
      model: "*",
      label: defaults.label,
      credits: defaults.credits,
      creditsPerUnit: defaults.creditsPerUnit,
      unit: defaults.unit,
      status: "active",
      version: Math.max(1, Number(wildcard?.version || 0) + (wildcard ? 1 : 0)),
      seededDefaultVersion: 5,
      updatedAt: now(),
    } as never);
  }

  if (capabilityMarker?.applied !== true) {
    await syncFixedGenerationCapabilityPrices(
      DEFAULT_GENERATION_RULES.map((defaults) => {
      const existingRule = existingRows.find((row) =>
        String(row.operation || "").trim().toLowerCase() === defaults.operation &&
        (!row.model || String(row.model).trim() === "*"),
      );
      const id = String(existingRule?.id || String(existingRule?.__name || "").split("/").pop() || "default-" + defaults.operation.replace(/[^a-z0-9-]/g, "-"));
      return {
        ...(existingRule || defaults),
        ...defaults,
        id,
        model: "*",
        status: "active",
        version: Math.max(1, Number(existingRule?.version || 1)),
      };
      }),
    );
    await adminSetDoc(CAPABILITY_SYNC_MARKER, { applied: true, version: 1, updatedAt: now() } as never);
  }
  await adminSetDoc(PRICING_DEFAULTS_MARKER, {
    applied: true,
    version: 5,
    updatedAt: now(),
    source: "BQ credit pricing defaults",
  } as never);
}

const IMAGE_GENERATION_TIER_RULES: Array<{ operation: string; label: string; credits: number }> = [
  { operation: "image.generate.low.square", label: "Image generation · Low · token-metered", credits: 0 },
  { operation: "image.generate.low.rectangle", label: "Image generation · Low · token-metered", credits: 0 },
  { operation: "image.generate.medium.square", label: "Image generation · Medium · token-metered", credits: 0 },
  { operation: "image.generate.medium.rectangle", label: "Image generation · Medium · token-metered", credits: 0 },
  { operation: "image.generate.high.square", label: "Image generation · High · token-metered", credits: 0 },
  { operation: "image.generate.high.rectangle", label: "Image generation · High · token-metered", credits: 0 }
];
const IMAGE_GENERATION_TIER_MARKER = "adminAdvancedOptions/bq_image_generation_tiers_v4";
async function ensureImageGenerationTierRules(): Promise<void> {
  const marker = await adminGetDoc(IMAGE_GENERATION_TIER_MARKER);
  if (marker?.applied === true && num(marker.version) >= 4) return;
  const existingRows = await adminListDocs("generationCostRules");
  for (const item of IMAGE_GENERATION_TIER_RULES) {
    const matching = existingRows.filter((row) => String(row.operation || "").trim().toLowerCase() === item.operation);
    const existing = matching.find((row) => !row.model || String(row.model).trim() === "*");
    let canonicalId: string;
    if (existing) {
      canonicalId = String(existing.id || String(existing.__name || "").split("/").pop());
      if (existing.seededDefaultVersion && num(existing.version, 1) <= 1) {
        await adminSetDoc(`generationCostRules/${canonicalId}`, {
          ...existing, operation: item.operation, model: "*", label: item.label,
          credits: 0, creditsPerUnit: 0, unit: "none", status: "active",
          version: 2, seededDefaultVersion: 2, updatedAt: now()
        } as never);
      }
    } else {
      canonicalId = "default-" + item.operation.replace(/[^a-z0-9-]/g, "-");
      await adminSetDoc(`generationCostRules/${canonicalId}`, { id: canonicalId, operation: item.operation, model: "*", label: item.label, credits: 0, creditsPerUnit: 0, unit: "none", status: "active", version: 1, seededDefaultVersion: 2, updatedAt: now() } as never);
    }
    for (const duplicate of matching) {
      const duplicateId = String(duplicate.id || String(duplicate.__name || "").split("/").pop() || "");
      if (duplicateId && duplicateId !== canonicalId) await adminDeleteDoc(`generationCostRules/${duplicateId}`);
    }
  }
  const generationRows = existingRows.filter(row => String(row.operation || "").trim().toLowerCase() === "image.generate");
  const generationPrimary = generationRows.find(row => !row.model || String(row.model).trim() === "*");
  const generationId = String(generationPrimary?.id || String(generationPrimary?.__name || "").split("/").pop() || "default-image-generate");
  await adminSetDoc(`generationCostRules/${generationId}`, {
    ...(generationPrimary || {}), id: generationId, operation: "image.generate", model: "*",
    label: "Image generation · token-metered",
    credits: 0, creditsPerUnit: 0, unit: "none", status: "active",
    version: Math.max(1, Number(generationPrimary?.version || 0) + (generationPrimary ? 1 : 0)),
    seededDefaultVersion: 4, updatedAt: now(),
  } as never);
  for (const duplicate of generationRows) {
    const duplicateId = String(duplicate.id || String(duplicate.__name || "").split("/").pop() || "");
    if (duplicateId && duplicateId !== generationId) await adminDeleteDoc(`generationCostRules/${duplicateId}`);
  }
  const editRows = existingRows.filter(row => String(row.operation || "").trim().toLowerCase() === "image.edit");
  const editPrimary = editRows.find(row => !row.model || String(row.model).trim() === "*");
  const editId = String(editPrimary?.id || String(editPrimary?.__name || "").split("/").pop() || "default-image-edit-shared");
  await adminSetDoc(`generationCostRules/${editId}`, {
    ...(editPrimary || {}), id: editId, operation: "image.edit", model: "*",
    label: "Image editing uses image generation quality tiers",
    credits: 0, creditsPerUnit: 0, unit: "none", status: "active",
    version: Math.max(1, Number(editPrimary?.version || 0) + (editPrimary ? 1 : 0)), updatedAt: now(),
  } as never);
  for (const duplicate of editRows) {
    const duplicateId = String(duplicate.id || String(duplicate.__name || "").split("/").pop() || "");
    if (duplicateId && duplicateId !== editId) await adminDeleteDoc(`generationCostRules/${duplicateId}`);
  }
  await adminSetDoc("adminAdvancedOptions/capability_image_generation", {
    name: "image_generation", creditCost: 0, billingMode: "token", sharedPricingOperation: "gpt-image-2.5-sunburst", updatedAt: now(),
  } as never);
  await adminSetDoc("adminAdvancedOptions/capability_image_edit", {
    name: "image_edit", creditCost: 0, billingMode: "token", sharedPricingOperation: "gpt-image-2.5-sunburst", updatedAt: now(),
  } as never);
  await adminSetDoc(IMAGE_GENERATION_TIER_MARKER, { applied: true, version: 4, updatedAt: now() } as never);
}


export async function listGenerationRules(): Promise<GenerationRule[]> {
  await ensureDefaultGenerationRules();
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

async function syncFixedGenerationCapabilityPrices(rows: Array<Record<string, unknown>>): Promise<void> {
  for (const row of rows) {
    const operation = String(row.operation || "").trim().toLowerCase();
    const model = String(row.model || "*").trim();
    if (row.status !== "active" || row.unit !== "none" || (model && model !== "*")) continue;
    if (operation === "image.generate" || operation === "image.edit") continue;
    const mapped = GENERATION_CAPABILITY_ALIASES[operation] ||
      (operation.startsWith("feature.") ? operation.slice("feature.".length) : "");
    const capability = String(mapped || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 100);
    if (!capability) continue;
    const id = String(row.id || String(row.__name || "").split("/").pop() || "");
    await adminSetDoc(`adminAdvancedOptions/capability_${capability}`, {
      name: capability,
      creditCost: Number(row.credits || 0),
      pricingRuleId: id,
      pricingRuleVersion: Number(row.version || 1),
      updatedAt: now(),
    } as never);
  }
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

export const deleteTokenRule = (id: string) => adminDeleteDoc(`tokenPricingRules/${id}`);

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
