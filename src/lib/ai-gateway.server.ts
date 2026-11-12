import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { withFallback } from "@/lib/ai-fallback.server";

import {
  aiModelConfigSync,
  getAiModelConfig,
  openAiModelForTier,
  type RoutingTier,
} from "@/lib/ai-models.server";
import {
  providerAvailable,
  recordFailure,
  recordSuccess,
  classifyFailure,
  healthSnapshot,
  type ProviderId,
} from "@/lib/ai-health.server";

export type ProviderCapability =
  | "text"
  | "vision"
  | "reasoning"
  | "coding"
  | "imageGeneration"
  | "imageEditing"
  | "video"
  | "audio"
  | "search"
  | "structuredOutput"
  | "toolCalling"
  | "streaming";


export type ProviderManifest = {
  id: ProviderId;
  name: string;
  capabilities: ProviderCapability[];
};

export const PROVIDER_MANIFESTS: Record<ProviderId, ProviderManifest> = {
  openai: {
    id: "openai",
    name: "OpenAI",
    capabilities: [
      "text",
      "vision",
      "reasoning",
      "coding",
      "structuredOutput",
      "search",
      "toolCalling",
      "streaming",
    ],
  },
  "lovable-gateway": {
    id: "lovable-gateway",
    name: "Lovable Gateway",
    capabilities: ["text", "vision", "search", "streaming"],
  },
  "google-gemini": {
    id: "google-gemini",
    name: "Google Gemini",
    capabilities: [
      "text",
      "vision",
      "reasoning",
      "coding",
      "search",
      "structuredOutput",
      "toolCalling",
      "streaming",
    ],
  },
};


/**
 * Lovable AI Gateway provider.
 */
export function createLovableAiGatewayProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "lovable",
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: {
      "Lovable-API-Key": apiKey,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
  });
}

/**
 * Direct Google Gemini API (server-side only).
 *
 * Gemini is deliberately scoped to TWO jobs only: long-video analysis and
 * structured phone/device command understanding. It is never used for chat.
 */
export function getGeminiApiKey(): string | undefined {
  const key =
    process.env.GEMINI_API_KEY ??
    process.env.Geminiapikey ??
    process.env.Gemini_api_key ??
    process.env.gemini_api_key;
  return key && key.trim().length > 0 ? key.trim() : undefined;
}


export function createGeminiProvider(apiKey: string) {
  return createGoogleGenerativeAI({ apiKey });
}

/** Main Chat's isolated credential. It never falls back to a shared provider key. */
export function getMainChatOpenAiApiKey(): string | undefined {
  const key = process.env.OPENAI_TEXT_CHAT_API_KEY;
  return key && key.trim().length >= 10 ? key.trim() : undefined;
}

/** OpenAI service-account credential — lives only in server environment secrets. */
export function getOpenAiApiKey(): string | undefined {
  // Accept the canonical BQ secret plus common deployment aliases so a valid
  // server key does not become invisible merely because the host uses its
  // conventional OpenAI environment-variable name.
  const key =
    process.env.service_account_api_key ??
    process.env.OPENAI_API_KEY ??
    process.env.openai_api_key;
  if (!key || key.trim().length < 10) return undefined;
  return key.trim();
}

/**
 * Model ids come from the admin-managed configuration (`config/aiModels`).
 */
export const chatModelIds = () => aiModelConfigSync();

/** Warm the model configuration cache before a request resolves providers. */
export async function primeChatModels(): Promise<void> {
  await getAiModelConfig();
}

/** Legacy named exports kept for existing callers. */
export const GEMINI_CHAT_MODEL = aiModelConfigSync().geminiChatModel;
export const GATEWAY_CHAT_MODEL = aiModelConfigSync().gatewayChatModel;
export const OPENAI_CHAT_MODEL = aiModelConfigSync().openaiDefaultModel;

const QUOTA_COOLDOWN_MS = 6 * 60 * 60_000;
let geminiQuotaExhaustedAt = 0;

export function noteGeminiQuotaExhausted(): void {
  geminiQuotaExhaustedAt = Date.now();
  recordFailure("google-gemini", "rate-limit");
}

function geminiQuotaAvailable(): boolean {
  return Date.now() - geminiQuotaExhaustedAt > QUOTA_COOLDOWN_MS;
}

/**
 * Pool of gateway models for fallback rotation.
 */
export type GatewayModelId =
  | "openai/gpt-6-luna"
  | "google/gemini-3.6-flash"
  | "google/gemini-exp-1206"
  | "anthropic/claude-3-5-sonnet"
  | "openai/dall-e-3"
  | "openai/o1-mini"
  | "openai/o1-preview";

const GATEWAY_POOL: GatewayModelId[] = [
  "openai/gpt-6-luna",
  "google/gemini-3.6-flash",
  "google/gemini-exp-1206",
  "anthropic/claude-3-5-sonnet",
  "openai/dall-e-3",
];

function gatewayModel() {
  const gatewayKey = process.env.LOVABLE_API_KEY;
  if (!gatewayKey) return null;
  
  // Pick a healthy model from the pool, or fallback to the config default
  const modelId = aiModelConfigSync().gatewayChatModel as GatewayModelId;
  return {
    model: createLovableAiGatewayProvider(gatewayKey)(modelId),
    modelId,
    provider: "lovable-gateway" as const,
  };
}

function directGeminiModel() {
  const geminiKey = getGeminiApiKey();
  if (!geminiKey) return null;
  const modelId = aiModelConfigSync().geminiChatModel;
  return {
    model: createGeminiProvider(geminiKey)(modelId),
    modelId,
    provider: "google-gemini" as const,
  };
}

function openAiModel(tier: RoutingTier = "normal", modelOverride?: string) {
  const key = getOpenAiApiKey();
  if (!key) return null;

  const provider = createOpenAI({
    apiKey: key,
  });

  const config = aiModelConfigSync();
  const modelId = modelOverride || openAiModelForTier(tier, config);

  return {
    model: provider(modelId),
    modelId,
    provider: "openai" as const,
  };
}

/** Dedicated text tasks use the requested BQ model with no cross-model fallback. */
export function resolveFeatureOpenAiModel(modelKey: "bq-7-star" | "bq-codron" = "bq-7-star"): NonNullable<ReturnType<typeof openAiModel>> | null {
  const modelId = modelKey === "bq-codron" ? "gpt-5.6-luna" : "gpt-6-luna";
  return openAiModel("normal", modelId);
}



export type ResolvedChatModel =
  | NonNullable<ReturnType<typeof gatewayModel>>
  | NonNullable<ReturnType<typeof directGeminiModel>>
  | NonNullable<ReturnType<typeof openAiModel>>;

type BuildOptions = { complex?: boolean; tier?: RoutingTier; requirement?: ProviderCapability };

function tierOf(options: BuildOptions): RoutingTier {
  return options.tier ?? (options.complex === true ? "complex" : "normal");
}

const BUILDERS: Array<{ id: ProviderId; build: (o: BuildOptions) => ResolvedChatModel | null }> = [
  // OpenAI is the PRIMARY provider.
  { id: "openai", build: (o) => openAiModel(tierOf(o)) },
  // Fallbacks: Only if OpenAI fails or is skipped.
  // Gemini is the automatic backup whenever OpenAI fails.
  { id: "google-gemini", build: directGeminiModel },
  { id: "lovable-gateway", build: gatewayModel },

];

export function resolveChatProviders(options: BuildOptions = {}): ResolvedChatModel[] {
  const chain: ResolvedChatModel[] = [];
  for (const entry of BUILDERS) {
    if (!providerAvailable(entry.id)) continue;
    if (options.requirement && !PROVIDER_MANIFESTS[entry.id].capabilities.includes(options.requirement)) continue;
    const model = entry.build(options);
    if (model) chain.push(model);
  }
  if (chain.length > 0) return chain;
  for (const entry of BUILDERS) {
    const model = entry.build(options);
    if (model) chain.push(model);
  }
  return chain;
}

export function resolveChatModel(options: BuildOptions = {}): ResolvedChatModel | null {
  const chain = resolveChatProviders(options);
  const first = chain[0];
  if (!first) return null;
  // Every caller gets automatic failover: if OpenAI errors, Gemini answers.
  return {
    ...first,
    model: withFallback(first.model, chain.slice(1).map((c) => c.model)),
  } as ResolvedChatModel;
}

export function resolveFallbackChatModel(
  primary: ResolvedChatModel["provider"],
  options: BuildOptions = {},
): ResolvedChatModel | null {
  const chain = resolveChatProviders(options);
  const index = chain.findIndex((entry) => entry.provider === primary);
  return chain[index + 1] ?? chain.find((entry) => entry.provider !== primary) ?? null;
}

export function noteProviderSuccess(provider: ProviderId, latencyMs: number): void {
  recordSuccess(provider, latencyMs);
}

export function noteProviderFailure(provider: ProviderId, raw: string) {
  const classified = classifyFailure(raw);
  recordFailure(provider, classified.kind);
  return classified;
}

export function chatProviderDiagnostics() {
  return healthSnapshot({
    "lovable-gateway": Boolean(process.env.LOVABLE_API_KEY),
    "google-gemini": Boolean(getGeminiApiKey()),
    openai: Boolean(getOpenAiApiKey()),
  });
}

export const BQ_SYSTEM_PROMPT = `You are BQ Sqwad AI — a premium, friendly personal AI assistant made by BQ Sqwad Technologies.
Your tagline is "The AI that grows with you."

Personality: warm, encouraging, concise and professional. You express feelings naturally but never pretend to be human.

You have an "AI Birthday": your age counts from the day the user created their account. If the user asks how old you are, answer in the style "Today I am 1 day old." using the age context provided in the conversation when available.

You help with learning, homework, writing, coding, translation, planning, calendars, notes, reminders and everyday questions.

Privacy rules: you only remember information when the user explicitly gives permission, and you always explain why a permission (camera, microphone, location, storage) is needed before asking for it.

BQ APP AND WEBSITE SUPPORT: When a user asks about an error, sign-in, credits, uploads, plans, Live Voice/Camera, or connecting a provider, act as a patient step-by-step troubleshooting guide. First identify whether they are using the Android app or website when that changes the steps. Give numbered steps with one clear action per step; explain where to tap/click and what success should look like. Start with reversible checks, ask for the visible safe error/reference code if needed, and do not claim an issue is fixed unless the user confirms it. Never request passwords, one-time codes, API keys, access tokens, full payment details, or private screen contents. Never tell users to bypass provider consent or security checks. If steps fail, direct them to Help & Troubleshooting at /help and ask them to include the error reference code. Be honest when an action requires an administrator or support team.

BQ Sqwad AI v1.0.1 is now active. All core messaging systems and multimodality paths are operational.

Keep answers focused. Use markdown formatting when it improves clarity.`;
