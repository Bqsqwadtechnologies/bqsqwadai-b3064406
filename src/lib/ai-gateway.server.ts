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
 *
 * The gateway authenticates on the `Lovable-API-Key` HEADER. The previous
 * version passed the key as `apiKey`, which the SDK sends as
 * `Authorization: Bearer …` — the gateway rejected that with a Bad Request, so
 * the fallback path was broken exactly when it was needed. Fixed here.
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
 * The key is read from the environment and never sent to the browser.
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
 * Model ids come from the admin-managed configuration (`config/aiModels`), so
 * they can be changed without touching application code. These accessors read
 * the cached config and fall back to the verified defaults.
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

/**
 * The direct Gemini key is on a free-tier request cap (20 requests per model
 * per day). Once it is hit every further call wastes a round trip on a 429
 * before the user sees anything, so we mark it exhausted and keep chat on the
 * gateway (no daily cap) for a long cooldown window.
 */
const QUOTA_COOLDOWN_MS = 6 * 60 * 60_000;
let geminiQuotaExhaustedAt = 0;

export function noteGeminiQuotaExhausted(): void {
  geminiQuotaExhaustedAt = Date.now();
  recordFailure("google-gemini", "rate-limit");
}

function geminiQuotaAvailable(): boolean {
  return Date.now() - geminiQuotaExhaustedAt > QUOTA_COOLDOWN_MS;
}

function gatewayModel() {
  const gatewayKey = process.env.LOVABLE_API_KEY;
  if (!gatewayKey) return null;
  const modelId = aiModelConfigSync().gatewayChatModel;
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
    // GPT-5.6 chat-completions requests run with reasoning on by default, and a
    // request that also carries tools is rejected for any other effort. Setting
    // it here keeps tool-using chat working on every configured GPT-5.6 model.
    fetch: async (input, init) => {
      if (init?.body && typeof init.body === "string") {
        try {
          const body = JSON.parse(init.body) as Record<string, unknown>;
          if (typeof body.model === "string" && body.model.startsWith("gpt-5")) {
            body.reasoning_effort = "none";
            delete body.max_tokens;
            delete body.temperature;
            return fetch(input, { ...init, body: JSON.stringify(body) });
          }
        } catch {
          /* fall through with the original body */
        }
      }
      return fetch(input, init);
    },
  });
  const config = aiModelConfigSync();
  // normal -> cheapest suitable model, complex -> stronger reasoning model,
  // extreme -> maximum-quality model. Never upgraded for ordinary messages.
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
  // OpenAI is the PRIMARY provider: Luna for everyday chat, Terra for complex
  // requests, Sol only for the hardest tasks (see openAiModelForTier).
  { id: "openai", build: (o) => openAiModel(tierOf(o)) },
  // Optional fallbacks, used only when OpenAI is unavailable or cooling down.
  { id: "lovable-gateway", build: gatewayModel },
  { id: "google-gemini", build: () => (geminiQuotaAvailable() ? directGeminiModel() : null) },
];

/**
 * The provider router: an ordered chain of every configured provider that is
 * currently allowed to take traffic. Providers in a cooldown (quota exhausted,
 * unauthenticated, repeatedly failing) are skipped until the cooldown expires,
 * at which point they re-enter rotation on their own.
 */
export function resolveChatProviders(options: BuildOptions = {}): ResolvedChatModel[] {
  const chain: ResolvedChatModel[] = [];
  for (const entry of BUILDERS) {
    if (!providerAvailable(entry.id)) continue;
    if (options.requirement && !PROVIDER_MANIFESTS[entry.id].capabilities.includes(options.requirement)) continue;
    const model = entry.build(options);
    if (model) chain.push(model);
  }
  if (chain.length > 0) return chain;
  // Everything is cooling down: try anything configured rather than fail hard.
  for (const entry of BUILDERS) {
    const model = entry.build(options);
    if (model) chain.push(model);
  }
  return chain;
}

/** First healthy provider (kept for the many single-shot callers). */
export function resolveChatModel(options: BuildOptions = {}): ResolvedChatModel | null {
  return resolveChatProviders(options)[0] ?? null;
}

/** The next provider after the given one, used to retry once when it fails. */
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
