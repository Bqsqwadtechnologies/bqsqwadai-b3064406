import { createOpenAI } from "@ai-sdk/openai";
import { type RoutingTier, openAiModelForTier, aiModelConfigSync } from "./ai-models.server";
import { type LanguageModel } from "ai";

/**
 * Isolated configuration for the main text chatbot.
 * Strictly uses OPENAI_TEXT_CHAT_API_KEY with no fallback to other systems.
 */
export function getMainChatModel(tier: RoutingTier = "normal"): { model: LanguageModel; modelId: string } {
  const key = process.env.service_account_api_key ?? process.env.OPENAI_TEXT_CHAT_API_KEY;
  
  if (!key || key.trim().length < 10) {
    throw new Error("CRITICAL: Main Chatbot OpenAI key is not configured. Please add OPENAI_TEXT_CHAT_API_KEY to secrets.");
  }

  const provider = createOpenAI({
    apiKey: key.trim(),
  });

  const config = aiModelConfigSync();
  const modelId = openAiModelForTier(tier, config);

  return {
    model: provider(modelId) as LanguageModel,
    modelId,
  };
}
