import { createOpenAI } from "@ai-sdk/openai";
import { type RoutingTier } from "./ai-models.server";
import { type LanguageModel } from "ai";
import { getOpenAiApiKey } from "./ai-gateway.server";

/**
 * Main chat is pinned to the only text model allowed in the OpenAI project.
 * API credentials stay server-side. Do not silently route to Gemini or a
 * gateway when OpenAI fails, because that changes provider, model and spend.
 */
export function getMainChatModel(_tier: RoutingTier = "normal"): { model: LanguageModel; modelId: string } {
  const key = getOpenAiApiKey();
  if (!key || key.length < 10) {
    throw new Error("OpenAI is not configured for main chat. Check the server-side OpenAI API key.");
  }

  const modelId = "gpt-6-luna";
  const provider = createOpenAI({ apiKey: key });
  return { model: provider.responses(modelId), modelId };
}
