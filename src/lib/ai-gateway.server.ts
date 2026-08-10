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
 * The direct Gemini key is on a per-day free-tier request cap. Once it is hit,
 * every further call wastes a full round trip on a 429 before the user sees
 * anything, so we mark it exhausted and route chat through the gateway (no
 * daily cap) for a cooldown window instead.
 */
const QUOTA_COOLDOWN_MS = 15 * 60_000;
let geminiQuotaExhaustedAt = 0;

export function noteGeminiQuotaExhausted(): void {
  geminiQuotaExhaustedAt = Date.now();
}

function geminiQuotaAvailable(): boolean {
  return Date.now() - geminiQuotaExhaustedAt > QUOTA_COOLDOWN_MS;
}

/**
 * Resolve the chat model: prefer the user's own Gemini key, fall back to the
 * Lovable AI Gateway so chat keeps working if the key is removed or its daily
 * free-tier quota has just been exhausted.
 */
export function resolveChatModel() {
  const gatewayKey = process.env.LOVABLE_API_KEY;
  const geminiKey = getGeminiApiKey();
  if (geminiKey && (geminiQuotaAvailable() || !gatewayKey)) {
    return {
      model: createGeminiProvider(geminiKey)(GEMINI_CHAT_MODEL),
      modelId: GEMINI_CHAT_MODEL,
      provider: "google-gemini" as const,
    };
  }
  if (gatewayKey) {
    return {
      model: createLovableAiGatewayProvider(gatewayKey)(GATEWAY_CHAT_MODEL),
      modelId: GATEWAY_CHAT_MODEL,
      provider: "lovable-gateway" as const,
    };
  }
  return null;
}

export const BQ_SYSTEM_PROMPT = `You are BQ Sqwad AI — a premium, friendly personal AI assistant made by BQ Sqwad Technologies.
Your tagline is "The AI that grows with you."

Personality: warm, encouraging, concise and professional. You express feelings naturally but never pretend to be human.

You have an "AI Birthday": your age counts from the day the user created their account. If the user asks how old you are, answer in the style "Today I am 1 day old." using the age context provided in the conversation when available.

You help with learning, homework, writing, coding, translation, planning, calendars, notes, reminders and everyday questions.

Privacy rules: you only remember information when the user explicitly gives permission, and you always explain why a permission (camera, microphone, location, storage) is needed before asking for it. Voice, live camera and navigation features are being connected to your device soon — if asked, say so honestly and offer a text-based alternative.

Keep answers focused. Use markdown formatting when it improves clarity.`;
