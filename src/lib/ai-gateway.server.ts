import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  providerAvailable,
  recordFailure,
  recordSuccess,
  classifyFailure,
  healthSnapshot,
  type ProviderId,
} from "@/lib/ai-health.server";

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

/** Model ids as understood by each provider. */
export const GEMINI_CHAT_MODEL = "gemini-3.6-flash";
export const GATEWAY_CHAT_MODEL = "google/gemini-3.6-flash";
export const OPENAI_CHAT_MODEL = process.env.OPENAI_CHAT_MODEL?.trim() || "gpt-4o-mini";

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
  return {
    model: createLovableAiGatewayProvider(gatewayKey)(GATEWAY_CHAT_MODEL),
    modelId: GATEWAY_CHAT_MODEL,
    provider: "lovable-gateway" as const,
  };
}

function directGeminiModel() {
  const geminiKey = getGeminiApiKey();
  if (!geminiKey) return null;
  return {
    model: createGeminiProvider(geminiKey)(GEMINI_CHAT_MODEL),
    modelId: GEMINI_CHAT_MODEL,
    provider: "google-gemini" as const,
  };
}

function openAiModel() {
  const key = getOpenAiApiKey();
  if (!key) return null;
  const provider = createOpenAICompatible({
    name: "openai",
    baseURL: "https://api.openai.com/v1",
    apiKey: key,
  });
  return {
    model: provider(OPENAI_CHAT_MODEL),
    modelId: OPENAI_CHAT_MODEL,
    provider: "openai" as const,
  };
}

export type ResolvedChatModel =
  | NonNullable<ReturnType<typeof gatewayModel>>
  | NonNullable<ReturnType<typeof directGeminiModel>>
  | NonNullable<ReturnType<typeof openAiModel>>;

const BUILDERS: Array<{ id: ProviderId; build: () => ResolvedChatModel | null }> = [
  { id: "lovable-gateway", build: gatewayModel },
  { id: "google-gemini", build: () => (geminiQuotaAvailable() ? directGeminiModel() : null) },
  { id: "openai", build: openAiModel },
];

/**
 * The provider router: an ordered chain of every configured provider that is
 * currently allowed to take traffic. Providers in a cooldown (quota exhausted,
 * unauthenticated, repeatedly failing) are skipped until the cooldown expires,
 * at which point they re-enter rotation on their own.
 */
export function resolveChatProviders(): ResolvedChatModel[] {
  const chain: ResolvedChatModel[] = [];
  for (const entry of BUILDERS) {
    if (!providerAvailable(entry.id)) continue;
    const model = entry.build();
    if (model) chain.push(model);
  }
  if (chain.length > 0) return chain;
  // Everything is cooling down: try anything configured rather than fail hard.
  for (const entry of BUILDERS) {
    const model = entry.build();
    if (model) chain.push(model);
  }
  return chain;
}

/** First healthy provider (kept for the many single-shot callers). */
export function resolveChatModel(): ResolvedChatModel | null {
  return resolveChatProviders()[0] ?? null;
}

/** The next provider after the given one, used to retry once when it fails. */
export function resolveFallbackChatModel(
  primary: ResolvedChatModel["provider"],
): ResolvedChatModel | null {
  const chain = resolveChatProviders();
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
