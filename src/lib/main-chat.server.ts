import { createOpenAI } from "@ai-sdk/openai";
import { type RoutingTier, openAiModelForTier, aiModelConfigSync } from "./ai-models.server";
import { type LanguageModel } from "ai";

/**
 * Isolated configuration for the main text chatbot.
 * Uses the OpenAI service-account credential (server-side only, never exposed).
 */
export function getMainChatModel(tier: RoutingTier = "normal"): { model: LanguageModel; modelId: string } {
  const key = process.env.service_account_api_key;

  if (!key || key.trim().length < 10) {
    throw new Error("CRITICAL: The OpenAI service-account credential is not configured on the server.");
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
