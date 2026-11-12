import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { type RoutingTier } from "./ai-models.server";
import { type LanguageModel } from "ai";
import { getGeminiApiKey, getMainChatOpenAiApiKey, getOpenAiApiKey } from "./ai-gateway.server";
import { withFallback } from "./ai-fallback.server";

/**
 * Main chat always tries the configured primary model first. Gemini is
 * an emergency fallback only when the caller has confirmed an active Gemini
 * credit rule; each new request starts with the primary model again. Credentials stay
 * server-side and the actual provider used is exposed only to server settlement.
 */
export function getMainChatModel(
  _tier: RoutingTier = "normal",
  options: { geminiFallbackModelId?: string; modelId?: string; useDedicatedKey?: boolean } = {},
): {
  model: LanguageModel;
  modelId: string;
  getUsageTarget: () => { provider: "openai" | "google-gemini"; modelId: string };
} {
  const key = options.useDedicatedKey ? getMainChatOpenAiApiKey() : getOpenAiApiKey();
  if (!key || key.length < 10) {
    throw new Error("The primary model service is not configured for main chat.");
  }

  const modelId = options.modelId === "gpt-5.6-luna" ? "gpt-5.6-luna" : "gpt-6-luna";
  const primary = createOpenAI({ apiKey: key }).responses(modelId);
  let active: { provider: "openai" | "google-gemini"; modelId: string } = {
    provider: "openai",
    modelId,
  };

  const fallbackKey = options.geminiFallbackModelId ? getGeminiApiKey() : undefined;
  if (fallbackKey && options.geminiFallbackModelId) {
    const fallbackModelId = options.geminiFallbackModelId;
    const fallback = createGoogleGenerativeAI({ apiKey: fallbackKey })(fallbackModelId);
    const model = withFallback(primary, [fallback], () => {
      active = { provider: "google-gemini", modelId: fallbackModelId };
    });
    return { model, modelId, getUsageTarget: () => active };
  }

  return { model: primary, modelId, getUsageTarget: () => active };
}
