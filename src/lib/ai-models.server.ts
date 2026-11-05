/**
 * Central AI model + credit-metering configuration (server only).
 *
 * Model routing and request-size limits live here. All customer billing rates
 * are read from the shared `tokenPricingRules` collection.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

export type CreditMetering = {
  /** Server-enforced request-size limits; customer prices live in tokenPricingRules. */
  maxRequestTokens: number;
  maxOutputTokens: number;
};

export type AiModelConfig = {
  /** Direct Gemini API model id (primary provider). */
  geminiChatModel: string;
  /** Model id used through the AI gateway. */
  gatewayChatModel: string;
  /** Cheapest suitable OpenAI model for normal conversations. */
  openaiDefaultModel: string;
  /** Stronger chat model, used only when a request needs more reasoning. */
  openaiStrongModel: string;
  /** Maximum-quality chat model, used only for exceptionally hard tasks. */
  openaiExtremeModel: string;
  metering: CreditMetering;
  updatedAt?: string;
};

export const DEFAULT_METERING: CreditMetering = {
  maxRequestTokens: 8_000,
  maxOutputTokens: 512,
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
    // Terra/Sol values must not be selected.
    openaiDefaultModel: "gpt-6-luna",
    openaiStrongModel: "gpt-6-luna",
    openaiExtremeModel: "gpt-6-luna",
    metering: {
      // Only request-size limits belong in this model-routing document.
      // Keep an absolute per-request ceiling even if old config records or UI values are larger.
      maxRequestTokens: Math.min(
        8_000,
        Math.max(1_000, Math.round(num(metering.maxRequestTokens, DEFAULT_METERING.maxRequestTokens))),
      ),
      maxOutputTokens: Math.min(
        512,
        Math.max(128, Math.round(num(metering.maxOutputTokens, DEFAULT_METERING.maxOutputTokens))),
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


