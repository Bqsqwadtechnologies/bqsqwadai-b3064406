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
