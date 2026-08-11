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
  /** Never charge less than this for a billable request. */
  minimumCredits: number;
  /** Fallback when a provider returns no token usage at all. */
  fallbackCredits: number;
  /** Decimal places kept when charging. */
  precision: number;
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
  minimumCredits: 0.002,
  fallbackCredits: 0.05,
  precision: 4,
};

export const DEFAULT_AI_MODELS: AiModelConfig = {
  geminiChatModel: "gemini-3.6-flash",
  gatewayChatModel: "google/gemini-3.6-flash",
  openaiDefaultModel: "gpt-5.6-luna",
  openaiStrongModel: "gpt-5.6-terra",
  openaiExtremeModel: "gpt-5.6-sol",
  metering: DEFAULT_METERING,
};

let cache: AiModelConfig = DEFAULT_AI_MODELS;
let loadedAt = 0;
const TTL = 60_000;

function normalise(raw: Record<string, unknown> | null): AiModelConfig {
  if (!raw) return DEFAULT_AI_MODELS;
  const text = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
  const num = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
  const metering = (raw.metering ?? {}) as Record<string, unknown>;
  return {
    geminiChatModel: text(raw.geminiChatModel, DEFAULT_AI_MODELS.geminiChatModel),
    gatewayChatModel: text(raw.gatewayChatModel, DEFAULT_AI_MODELS.gatewayChatModel),
    openaiDefaultModel: text(raw.openaiDefaultModel, DEFAULT_AI_MODELS.openaiDefaultModel),
    openaiStrongModel: text(raw.openaiStrongModel, DEFAULT_AI_MODELS.openaiStrongModel),
    openaiExtremeModel: text(raw.openaiExtremeModel, DEFAULT_AI_MODELS.openaiExtremeModel),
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
      precision: Math.min(6, Math.max(0, Math.round(num(metering.precision, DEFAULT_METERING.precision)))),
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

/** Credits for one AI response, from the provider's real token usage. */
export function creditsForUsage(
  usage: { inputTokens?: number; outputTokens?: number },
  metering: CreditMetering = cache.metering,
): number {
  const input = Math.max(0, Math.round(usage.inputTokens ?? 0));
  const output = Math.max(0, Math.round(usage.outputTokens ?? 0));
  if (input === 0 && output === 0) return round(metering.fallbackCredits, metering.precision);
  const raw = input * metering.creditsPerInputToken + output * metering.creditsPerOutputToken;
  return round(Math.max(metering.minimumCredits, raw), metering.precision);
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
export type RoutingTier = "normal" | "complex" | "extreme";

export function openAiModelForTier(tier: RoutingTier, config: AiModelConfig = cache): string {
  if (tier === "extreme") return config.openaiExtremeModel;
  if (tier === "complex") return config.openaiStrongModel;
  return config.openaiDefaultModel;
}

const COMPLEX_SIGNALS =
  /\b(analys(e|is|ze)|architect|refactor|debug|optimi[sz]e|algorithm|derive|proof|prove|theorem|strategy|migration|benchmark|trade-?offs?|compare in detail|step by step|reason(ing)? through|research)\b/i;
const EXTREME_SIGNALS =
  /\b(formal proof|mathematical proof|whole codebase|entire codebase|end-to-end architecture|threat model|security audit|legal analysis|research paper|dissertation|prove rigorously|multi-?step plan for|financial model)\b/i;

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
}): RoutingTier {
  const text = (input.text ?? "").trim();
  const chars = text.length;
  if (EXTREME_SIGNALS.test(text) || (input.deep === true && chars > 4_000)) return "extreme";
  if (input.deep === true) return "complex";
  if (chars > 6_000) return "complex";
  if (COMPLEX_SIGNALS.test(text) && chars > 240) return "complex";
  if (input.hasFile === true && chars > 400) return "complex";
  return "normal";
}
