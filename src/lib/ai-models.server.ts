/**
 * Central AI model + credit-metering configuration (server only).
 *
 * Every model id used by BQ Sqwad AI lives here, not in the frontend, and every
 * value is overridable from the admin dashboard (Firestore `config/aiModels`).
 * Only verified API model ids are used as defaults — the OpenAI ids below were
 * confirmed against the configured project's /v1/models listing.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

export type CreditMetering = {
  /** Credits charged per input token (fractional). */
  creditsPerInputToken: number;
  /** Credits charged per output token (fractional). */
  creditsPerOutputToken: number;
  /** Credits charged per cached (discounted) input token. */
  creditsPerCachedInputToken: number;
  /** Never charge less than this for a billable request. */
  minimumCredits: number;
  /** Fallback when a provider returns no token usage at all. */
  fallbackCredits: number;
  /** Decimal places kept when charging. */
  precision: number;
  /**
   * Global conversion rate applied to every metered charge. Raising it makes
   * every request cost proportionally more credits without a code change.
   */
  conversionRate: number;
  /**
   * Per-model cost weights, matched against the model id (substring, case
   * insensitive). Terra and Sol cost the platform more per token, so they
   * consume proportionally more credits than the Luna default.
   */
  modelMultipliers: Record<string, number>;
  /** A paid request is refused when the balance would drop below this. */
  minimumBalance: number;
  /** Hard ceiling on the estimated input tokens of one request. */
  maxRequestTokens: number;
  /** Maximum generated tokens per step; server-enforced to prevent runaway output spend. */
  maxOutputTokens: number;
  /** Provider price reference (USD per million tokens) for cost reporting. */
  usdPerMillionInputTokens: number;
  usdPerMillionOutputTokens: number;
};

export type AiModelConfig = {
  /** Direct Gemini API model id (primary provider). */
  geminiChatModel: string;
  /** Model id used through the AI gateway. */
  gatewayChatModel: string;
  /** Cheapest suitable OpenAI model for normal conversations. */
  openaiDefaultModel: string;
  /** Stronger OpenAI model, used only when a request needs more reasoning. */
  openaiStrongModel: string;
  /** Maximum-quality OpenAI model, used only for exceptionally hard tasks. */
  openaiExtremeModel: string;
  metering: CreditMetering;
  updatedAt?: string;
};

export const DEFAULT_METERING: CreditMetering = {
  creditsPerInputToken: 0.00003,
  creditsPerOutputToken: 0.00024,
  creditsPerCachedInputToken: 0.000003,
  minimumCredits: 0.002,
  fallbackCredits: 0.05,
  precision: 7,
  conversionRate: 1,
  modelMultipliers: {
    luna: 1,
    terra: 3,
    sol: 8,
    gemini: 0.8,
  },
  minimumBalance: 0,
  maxRequestTokens: 8_000,
  maxOutputTokens: 512,
  usdPerMillionInputTokens: 0.1,
  usdPerMillionOutputTokens: 0.8,
};

export const DEFAULT_AI_MODELS: AiModelConfig = {
  geminiChatModel: "gemini-3.6-flash",
  gatewayChatModel: "google/gemini-3.6-flash",
  openaiDefaultModel: "gpt-6-luna",
  // The current OpenAI project allowlist permits only GPT-6 Luna for chat.
  // Keep all chat tiers on that allowed model until another chat model is explicitly allowed.
  openaiStrongModel: "gpt-6-luna",
  openaiExtremeModel: "gpt-6-luna",
  metering: DEFAULT_METERING,
};

let cache: AiModelConfig = DEFAULT_AI_MODELS;
let loadedAt = 0;
const TTL = 5_000;

function normalise(raw: Record<string, unknown> | null): AiModelConfig {
  if (!raw) return DEFAULT_AI_MODELS;
  const text = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
  const num = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
  const metering = (raw.metering ?? {}) as Record<string, unknown>;
  const multipliers: Record<string, number> = { ...DEFAULT_METERING.modelMultipliers };
  const storedMultipliers = metering.modelMultipliers;
  if (storedMultipliers && typeof storedMultipliers === "object") {
    for (const [key, value] of Object.entries(storedMultipliers as Record<string, unknown>)) {
      const weight = Number(value);
      if (key.trim() && Number.isFinite(weight) && weight >= 0) {
        multipliers[key.trim().toLowerCase()] = weight;
      }
    }
  }
  return {
    geminiChatModel: text(raw.geminiChatModel, DEFAULT_AI_MODELS.geminiChatModel),
    gatewayChatModel: (() => {
      const configured = text(raw.gatewayChatModel, DEFAULT_AI_MODELS.gatewayChatModel);
      // gpt-5.6-luna is reserved for the explicit BQ-Codron model selection.
      return /^openai\/gpt-5\.6(?:-|$)/i.test(configured)
        ? DEFAULT_AI_MODELS.gatewayChatModel
        : configured;
    })(),
    // Enforce the current project allowlist for chat model routing. Stored legacy
    // Terra/Sol values are blocked in the OpenAI project and must not be selected.
    openaiDefaultModel: "gpt-6-luna",
    openaiStrongModel: "gpt-6-luna",
    openaiExtremeModel: "gpt-6-luna",
    metering: {
      creditsPerInputToken: num(
        metering.creditsPerInputToken,
        DEFAULT_METERING.creditsPerInputToken,
      ),
      creditsPerOutputToken: num(
        metering.creditsPerOutputToken,
        DEFAULT_METERING.creditsPerOutputToken,
      ),
      minimumCredits: num(metering.minimumCredits, DEFAULT_METERING.minimumCredits),
      fallbackCredits: num(metering.fallbackCredits, DEFAULT_METERING.fallbackCredits),
      creditsPerCachedInputToken: num(
        metering.creditsPerCachedInputToken,
        DEFAULT_METERING.creditsPerCachedInputToken,
      ),
      conversionRate: (() => {
        const rate = num(metering.conversionRate, DEFAULT_METERING.conversionRate);
        return rate > 0 ? rate : DEFAULT_METERING.conversionRate;
      })(),
      modelMultipliers: multipliers,
      minimumBalance: num(metering.minimumBalance, DEFAULT_METERING.minimumBalance),
      // Keep an absolute per-request ceiling even if old config records or UI values are larger.
      maxRequestTokens: Math.min(
        8_000,
        Math.max(1_000, Math.round(num(metering.maxRequestTokens, DEFAULT_METERING.maxRequestTokens))),
      ),
      maxOutputTokens: Math.min(
        512,
        Math.max(128, Math.round(num(metering.maxOutputTokens, DEFAULT_METERING.maxOutputTokens))),
      ),
      usdPerMillionInputTokens: num(
        metering.usdPerMillionInputTokens,
        DEFAULT_METERING.usdPerMillionInputTokens,
      ),
      usdPerMillionOutputTokens: num(
        metering.usdPerMillionOutputTokens,
        DEFAULT_METERING.usdPerMillionOutputTokens,
      ),
      precision: Math.min(7, Math.max(0, Math.round(num(metering.precision, DEFAULT_METERING.precision)))),
    },
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  };
}

/** Async read (admin dashboard + request paths that can await). */
export async function getAiModelConfig(force = false): Promise<AiModelConfig> {
  if (!force && Date.now() - loadedAt < TTL) return cache;
  try {
    cache = normalise(await adminGetDoc("config/aiModels"));
  } catch {
    cache = DEFAULT_AI_MODELS;
  }
  loadedAt = Date.now();
  return cache;
}

/** Synchronous read of the last loaded config — safe defaults before warm-up. */
export function aiModelConfigSync(): AiModelConfig {
  return cache;
}

export async function saveAiModelConfig(next: Partial<AiModelConfig>): Promise<AiModelConfig> {
  const merged = normalise({ ...cache, ...next, updatedAt: new Date().toISOString() } as Record<
    string,
    unknown
  >);
  await adminSetDoc("config/aiModels", merged as unknown as Record<string, unknown>);
  cache = merged;
  loadedAt = Date.now();
  return merged;
}

/**
 * Cost weight for a model id. Terra/Sol are more expensive per token than the
 * Luna default, so their credit charge scales with the configured multiplier.
 * The longest matching key wins, so "gpt-5.6-terra" picks `terra`, not `gpt-5.6`.
 */
export function modelMultiplier(
  modelId: string | undefined,
  metering: CreditMetering = cache.metering,
): number {
  const id = (modelId ?? "").toLowerCase();
  if (!id) return 1;
  const entries = Object.entries(metering.modelMultipliers ?? {}).sort(
    (a, b) => b[0].length - a[0].length,
  );
  for (const [key, weight] of entries) {
    if (key && id.includes(key)) return weight > 0 ? weight : 1;
  }
  return 1;
}

export type TokenUsage = {
  inputTokens?: number;
  outputTokens?: number;
  /** Cached (already-prefilled) input tokens, billed at the discounted rate. */
  cachedInputTokens?: number;
};

/**
 * Credits for one AI response, from the provider's real token usage.
 *
 * credits = (fresh input × inRate + cached input × cachedRate + output × outRate)
 *           × model multiplier × admin conversion rate
 *
 * Nothing here is a per-message flat fee: two messages of different size and on
 * different models cost different amounts.
 */
export function creditsForUsage(
  usage: TokenUsage,
  metering: CreditMetering = cache.metering,
  modelId?: string,
): number {
  const rawInput = Math.max(0, Math.round(usage.inputTokens ?? 0));
  const cached = Math.min(rawInput, Math.max(0, Math.round(usage.cachedInputTokens ?? 0)));
  const fresh = Math.max(0, rawInput - cached);
  const output = Math.max(0, Math.round(usage.outputTokens ?? 0));
  const weight = modelMultiplier(modelId, metering) * (metering.conversionRate || 1);
  if (rawInput === 0 && output === 0) {
    return round(metering.fallbackCredits * weight, metering.precision);
  }
  const raw =
    (fresh * metering.creditsPerInputToken +
      cached * metering.creditsPerCachedInputToken +
      output * metering.creditsPerOutputToken) *
    weight;
  return round(Math.max(metering.minimumCredits, raw), metering.precision);
}

/** Estimated provider spend in USD for the same usage — accounting only. */
export function providerCostUsd(
  usage: TokenUsage,
  metering: CreditMetering = cache.metering,
  modelId?: string,
): number {
  const input = Math.max(0, Math.round(usage.inputTokens ?? 0));
  const output = Math.max(0, Math.round(usage.outputTokens ?? 0));
  const weight = modelMultiplier(modelId, metering);
  const usd =
    ((input * metering.usdPerMillionInputTokens + output * metering.usdPerMillionOutputTokens) /
      1_000_000) *
    weight;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

/**
 * Pre-flight estimate used for profit protection: charge nobody, but refuse to
 * start a request the balance cannot cover. Output is unknown before the model
 * runs, so a configurable expectation is assumed.
 */
export function estimateCreditsForRequest(input: {
  inputTokens: number;
  expectedOutputTokens?: number;
  modelId?: string;
  metering?: CreditMetering;
}): number {
  const metering = input.metering ?? cache.metering;
  const expectedOutput =
    input.expectedOutputTokens ?? Math.min(2_000, Math.max(400, Math.round(input.inputTokens / 2)));
  return creditsForUsage(
    { inputTokens: input.inputTokens, outputTokens: expectedOutput },
    metering,
    input.modelId,
  );
}

export function round(value: number, precision = DEFAULT_METERING.precision): number {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

/* ------------------------------ Model routing ----------------------------- */

/**
 * Routing levels. Ordinary messages must stay on the cheapest model — the two
 * stronger models are reserved for requests that genuinely need them, so cost
 * never climbs just because a message was sent.
 */
export type RoutingTier = "normal" | "complex" | "extreme" | "agent" | "research";

/** Capability match for a model/provider. */
export type ModelCapability =
  | "text"
  | "vision"
  | "reasoning"
  | "coding"
  | "search"
  | "toolCalling"
  | "streaming";

export function openAiModelForTier(tier: RoutingTier, config: AiModelConfig = cache): string {
  if (tier === "extreme" || tier === "agent" || tier === "research") return config.openaiExtremeModel;
  if (tier === "complex") return config.openaiStrongModel;
  return config.openaiDefaultModel;
}

const COMPLEX_SIGNALS =
  /\b(analys(e|is|ze)|architect|refactor|debug|optimi[sz]e|algorithm|derive|proof|prove|theorem|strategy|migration|benchmark|trade-?offs?|compare in detail|step by step|reason(ing)? through|research)\b/i;
const EXTREME_SIGNALS =
  /\b(formal proof|mathematical proof|whole codebase|entire codebase|end-to-end architecture|threat model|security audit|legal analysis|research paper|dissertation|prove rigorously|multi-?step plan for|financial model)\b/i;

const CODING_SIGNALS = /\b(code|typescript|python|react|component|function|bug|debug|refactor)\b/i;

/**
 * Server-side complexity classifier. Deliberately conservative: everyday chat,
 * questions, explanations, writing and short requests stay on the default
 * model. The strong model needs a real reasoning signal or a long prompt, and
 * the maximum model needs an explicitly hard task.
 */
export function classifyRoutingTier(input: {
  text: string;
  deep?: boolean;
  hasFile?: boolean;
  history?: string;
  requirements?: ModelCapability[];
}): RoutingTier {
  const text = (input.text ?? "").trim();
  const context = (input.history ?? "").toLowerCase();
  const chars = text.length;

  // Agent Mode
  if (/\b(research and plan|autonomous agent|execute a plan|multi-step task)\b/i.test(text)) {
    return "agent";
  }

  // Research Mode
  if (
    input.deep === true ||
    /\b(deep research|comprehensive analysis|detailed research)\b/i.test(text)
  ) {
    return "research";
  }

  // Professional/Complex tasks
  if (EXTREME_SIGNALS.test(text) || /\b(analyze|benchmark|security audit)\b/i.test(text)) {
    return "extreme";
  }

  // Attachments and vision use the stronger model, not the maximum-cost model.
  // Reserve the maximum tier for explicit deep research or clearly exceptional tasks.
  if (input.hasFile === true || input.requirements?.includes("vision")) return "complex";

  // Coding intent detection
  if (CODING_SIGNALS.test(text) && chars > 100) return "complex";

  if (chars > 12000) return "complex";
  if (COMPLEX_SIGNALS.test(text) && chars > 1000) return "complex";

  return "normal";
}


