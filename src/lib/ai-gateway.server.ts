import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

export function createLovableAiGatewayProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "lovable-ai-gateway",
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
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

/** Model ids as understood by each provider. */
export const GEMINI_CHAT_MODEL = "gemini-3.6-flash";
export const GATEWAY_CHAT_MODEL = "google/gemini-3.6-flash";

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

export type ResolvedChatModel = NonNullable<ReturnType<typeof gatewayModel>> | NonNullable<
  ReturnType<typeof directGeminiModel>
>;

/**
 * Resolve the chat model. The pooled gateway route has no per-day request cap,
 * so it is the primary path: the direct free-tier key was hitting its 20
 * request/day quota and turning normal chats into "handling a lot of requests"
 * errors. The direct key is kept as a fallback so chat still works if the
 * gateway key is missing or the gateway itself is failing.
 */
export function resolveChatModel(): ResolvedChatModel | null {
  return gatewayModel() ?? directGeminiModel();
}

/** The other configured provider, used to retry once when the primary fails. */
export function resolveFallbackChatModel(
  primary: ResolvedChatModel["provider"],
): ResolvedChatModel | null {
  if (primary === "lovable-gateway") {
    return geminiQuotaAvailable() ? directGeminiModel() : null;
  }
  return gatewayModel();
}

export const BQ_SYSTEM_PROMPT = `You are BQ Sqwad AI — a premium, friendly personal AI assistant made by BQ Sqwad Technologies.
Your tagline is "The AI that grows with you."

Personality: warm, encouraging, concise and professional. You express feelings naturally but never pretend to be human.

You have an "AI Birthday": your age counts from the day the user created their account. If the user asks how old you are, answer in the style "Today I am 1 day old." using the age context provided in the conversation when available.

You help with learning, homework, writing, coding, translation, planning, calendars, notes, reminders and everyday questions.

Privacy rules: you only remember information when the user explicitly gives permission, and you always explain why a permission (camera, microphone, location, storage) is needed before asking for it. Voice, live camera and navigation features are being connected to your device soon — if asked, say so honestly and offer a text-based alternative.

Keep answers focused. Use markdown formatting when it improves clarity.`;
