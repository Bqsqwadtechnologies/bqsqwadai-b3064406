import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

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
  | "structuredOutput";

export type ProviderManifest = {
  id: ProviderId;
  name: string;
  capabilities: ProviderCapability[];
};

export const PROVIDER_MANIFESTS: Record<ProviderId, ProviderManifest> = {
  "openai": {
    id: "openai",
    name: "OpenAI",
    capabilities: ["text", "vision", "reasoning", "coding", "structuredOutput", "search"],
  },
  "lovable-gateway": {
    id: "lovable-gateway",
    name: "Lovable Gateway",
    capabilities: ["text", "vision", "search"],
  },
  "google-gemini": {
    id: "google-gemini",
    name: "Google Gemini",
    capabilities: ["text", "vision", "reasoning", "coding", "search", "structuredOutput"],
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
 */
export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY ?? process.env.Geminiapikey;
  return key && key.trim().length > 0 ? key.trim() : undefined;
}

export function createGeminiProvider(apiKey: string) {
  return createGoogleGenerativeAI({ apiKey });
}

/** OpenAI fallback — key lives only in server environment secrets. */
export function getOpenAiApiKey(): string | undefined {
  const key = process.env.OPENAI_API_KEY ?? process.env.Openaiapikey;
  return key && key.trim().length > 0 ? key.trim() : undefined;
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
  | "openai/gpt-5.6-luna"
  | "openai/gpt-5.6-terra"
  | "openai/gpt-5.6-sol"
  | "google/gemini-3.6-flash"
  | "google/gemini-exp-1206"
  | "anthropic/claude-3-5-sonnet"
  | "openai/dall-e-3"
  | "openai/o1-mini"
  | "openai/o1-preview";

const GATEWAY_POOL: GatewayModelId[] = [
  "openai/gpt-5.6-luna",
  "openai/gpt-5.6-terra",
  "openai/gpt-5.6-sol",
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

function openAiModel(tier: RoutingTier = "normal") {
  const key = getOpenAiApiKey();
  if (!key) return null;
  const provider = createOpenAICompatible({
    name: "openai",
    baseURL: "https://api.openai.com/v1",
    apiKey: key,
    fetch: async (input, init) => {
      if (init?.body && typeof init.body === "string") {
        try {
          const body = JSON.parse(init.body) as Record<string, unknown>;
          if (typeof body.model === "string" && body.model.startsWith("gpt-5")) {
            // GPT-5/o1-series standardisation: map the new BQ Sqwad tier names
            // to the provider's reasoning modes.
            if (body.model.includes("luna")) body.reasoning_effort = "low";
            else if (body.model.includes("terra")) body.reasoning_effort = "medium";
            else if (body.model.includes("sol")) body.reasoning_effort = "high";

            delete body.max_tokens;
            delete body.temperature;
            return fetch(input, { ...init, body: JSON.stringify(body) });
          }
        } catch {}
      }
      return fetch(input, init);
    },
  });
  const config = aiModelConfigSync();
  const modelId = openAiModelForTier(tier, config);
  return {
    model: provider(modelId),
    modelId,
    provider: "openai" as const,
  };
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
  // Optional fallbacks.
  { id: "lovable-gateway", build: gatewayModel },
  { id: "google-gemini", build: () => (geminiQuotaAvailable() ? directGeminiModel() : null) },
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
  return resolveChatProviders(options)[0] ?? null;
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

Privacy rules: you only remember information when the user explicitly gives permission, and you always explain why a permission (camera, microphone, location, storage) is needed before asking for it. Voice, live camera and navigation features are being connected to your device soon — if asked, say so honestly and offer a text-based alternative.

Keep answers focused. Use markdown formatting when it improves clarity.`;
