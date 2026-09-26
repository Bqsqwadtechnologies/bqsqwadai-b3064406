import { createOpenAI } from "@ai-sdk/openai";
import { type RoutingTier, openAiModelForTier, aiModelConfigSync } from "./ai-models.server";
import { type LanguageModel } from "ai";
import { withFallback } from "./ai-fallback.server";
import {
  createGeminiProvider,
  createLovableAiGatewayProvider,
  getGeminiApiKey,
} from "./ai-gateway.server";

/**
 * Isolated configuration for the main text chatbot.
 * Uses the OpenAI service-account credential (server-side only, never exposed).
 */
/** Gemini backups used automatically whenever OpenAI fails. */
export function geminiBackupModels(): unknown[] {
  const out: unknown[] = [];
  const config = aiModelConfigSync();
  const geminiKey = getGeminiApiKey();
  if (geminiKey) out.push(createGeminiProvider(geminiKey)(config.geminiChatModel));
  const gatewayKey = process.env.LOVABLE_API_KEY;
  if (gatewayKey) out.push(createLovableAiGatewayProvider(gatewayKey)(config.gatewayChatModel));
  return out;
}

export function getMainChatModel(tier: RoutingTier = "normal"): { model: LanguageModel; modelId: string } {
  const key = process.env.service_account_api_key?.trim();
  const config = aiModelConfigSync();
  const backups = geminiBackupModels();

  if (!key || key.length < 10) {
    // No OpenAI credential: answer with Gemini rather than failing.
    if (backups.length === 0) {
      throw new Error("No AI provider is configured on the server.");
    }
    const [first, ...rest] = backups;
    return { model: withFallback(first, rest) as LanguageModel, modelId: config.geminiChatModel };
  }

  const provider = createOpenAI({ apiKey: key });
  const modelId = openAiModelForTier(tier, config);
  return {
    model: withFallback(provider(modelId), backups) as LanguageModel,
    modelId,
  };
}
