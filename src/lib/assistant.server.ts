/**
 * BQ Sqwad AI — CENTRAL ASSISTANT ROUTER (server only).
 *
 * Every AI experience in the platform (Chat, Learning, subjects, Companion,
 * Voice, Live AI, Studio, file analysis, translation, fact checking, business
 * assistant, device intent understanding) goes through this one module:
 *
 *   feature → router → size/complexity class → model tier → OpenAI (primary)
 *           → optional fallback providers → response + usage analytics
 *
 * No page configures a provider or model itself. OpenAI is primary; the tier
 * map lives in `ai-models.server.ts` (Luna for normal, Terra for complex, Sol
 * for the hardest work) and Gemini/gateway only take traffic when OpenAI is
 * unavailable or cooling down.
 *
 * The API key is read from the server environment inside this module only, is
 * never returned to callers and is never logged.
 */
import type { LanguageModel } from "ai";
import {
  primeChatModels,
  resolveChatProviders,
  noteProviderFailure,
  noteProviderSuccess,
  type ResolvedChatModel,
  type ProviderCapability,
} from "@/lib/ai-gateway.server";
import { classifyRoutingTier, type RoutingTier } from "@/lib/ai-models.server";


/** Internal request size class — used for routing, monitoring and analytics. */
export type AssistantSizeClass = "short" | "normal" | "long" | "complex";

/**
 * Cost protection. A normal user cannot push an unbounded context through the
 * platform: input is clamped server-side, and because credits are metered from
 * the provider's real token usage a larger prompt always costs proportionally
 * more.
 */
export const MAX_ASSISTANT_INPUT_CHARS = 50_000;
/** Requests above this are unusually expensive and worth warning about. */
export const EXPENSIVE_INPUT_CHARS = 16_000;

export function classifyAssistantSize(chars: number, tier: RoutingTier): AssistantSizeClass {
  if (tier !== "normal") return "complex";
  if (chars > 6_000) return "long";
  if (chars < 280) return "short";
  return "normal";
}

export type AssistantSelection = {
  /** Ordered provider chain: the first entry is used, the rest are fallbacks. */
  chain: ResolvedChatModel[];
  tier: RoutingTier;
  sizeClass: AssistantSizeClass;
  /** True when the prompt is large enough to warrant a cost warning. */
  expensive: boolean;
  /** True when the prompt had to be clamped by the cost guard. */
  clamped: boolean;
};

/**
 * The single model-selection entry point. Every surface calls this instead of
 * choosing a provider or model itself.
 */
export async function selectAssistant(input: {
  /** Representative user text for this request (last user turn is enough). */
  text: string;
  deep?: boolean;
  hasFile?: boolean;
  /** Force a tier when the surface already knows the work is heavy. */
  tier?: RoutingTier;
  history?: string;
  /** Explicit capability requirements (e.g. ['vision', 'streaming']). */
  requirements?: ProviderCapability[];
}): Promise<AssistantSelection> {
  await primeChatModels();
  const text = input.text ?? "";
  const tier =
    input.tier ??
    classifyRoutingTier({
      text,
      ...(input.deep === undefined ? {} : { deep: input.deep }),
      ...(input.hasFile === undefined ? {} : { hasFile: input.hasFile }),
      history: input.history,
      requirements: input.requirements as any, // Cast to RoutingTier requirements if needed
    });

  // Strict requirement: image-related queries must have vision capability.
  const reqs: ProviderCapability[] = input.requirements ?? [];
  if ((input.hasFile || /\b(image|picture|photo)\b/i.test(text)) && !reqs.includes("vision")) {
    reqs.push("vision");
  }

  return {
    chain: resolveChatProviders({ tier, requirement: reqs[0] }), // Use first requirement for resolution
    tier,
    sizeClass: classifyAssistantSize(text.length, tier),
    expensive: text.length > EXPENSIVE_INPUT_CHARS,
    clamped: text.length > MAX_ASSISTANT_INPUT_CHARS,
  };
}


/** Clamp any single text input to the cost-protection limit. */
export function clampAssistantInput(text: string, max = MAX_ASSISTANT_INPUT_CHARS): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n\n[Input truncated by BQ Sqwad AI to keep this request within safe limits.]`;
}

export type AssistantRunOptions = {
  /** Analytics label, e.g. "learning-lesson", "studio-copy", "translate". */
  feature: string;
  requestId?: string;
  uid?: string | null;
  system?: string;
  prompt?: string;
  /** Full message list for multimodal/history calls (mutually exclusive with prompt). */
  messages?: Array<Record<string, unknown>>;
  /** Text used for complexity classification when `messages` is used. */
  routingText?: string;
  tier?: RoutingTier;
  deep?: boolean;
  hasFile?: boolean;
  temperature?: number;
  requirements?: ProviderCapability[];
  /** Set false for internal helper calls that should not appear in usage analytics. */

  analytics?: boolean;
};

export type AssistantRunResult = {
  text: string;
  model: string;
  provider: ResolvedChatModel["provider"];
  tier: RoutingTier;
  sizeClass: AssistantSizeClass;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
};

/**
 * One-shot generation through the central router, with automatic failover down
 * the provider chain and consistent usage analytics for every feature.
 */
export async function runAssistant(options: AssistantRunOptions): Promise<AssistantRunResult> {
  const { generateText } = await import("ai");
  const requestId = options.requestId ?? `gen_${Date.now().toString(36)}`;
  const routingText = (options.routingText ?? options.prompt ?? "").trim();
  const selection = await selectAssistant({
    text: routingText,
    ...(options.deep === undefined ? {} : { deep: options.deep }),
    ...(options.hasFile === undefined ? {} : { hasFile: options.hasFile }),
    ...(options.tier === undefined ? {} : { tier: options.tier }),
    requirements: options.requirements,
    // Pass history to allow classifyRoutingTier to see conversation context
    ...(options.messages
      ? { history: (options.messages as any[]).map((m) => m.content).join("\n") }
      : {}),
  });

  if (selection.chain.length === 0) {
    throw new Error("BQ Sqwad AI is temporarily unavailable. Please try again shortly.");
  }

  const prompt = options.prompt === undefined ? undefined : clampAssistantInput(options.prompt);
  let lastError = "The AI could not respond.";

  for (const candidate of selection.chain) {
    const started = Date.now();
    try {
      const result = await generateText({
        model: candidate.model as LanguageModel,
        maxRetries: 2,
        ...(options.system ? { system: options.system } : {}),
        ...(prompt === undefined ? {} : { prompt }),
        ...(options.messages ? { messages: options.messages as never } : {}),
        ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
        // Multi-modal streaming speed fix: provide the request ID to the provider if supported
        headers: { "X-Request-ID": requestId }
      } as never);
      const latencyMs = Date.now() - started;
      noteProviderSuccess(candidate.provider, latencyMs);
      const inputTokens = result.usage?.inputTokens ?? 0;
      const outputTokens = result.usage?.outputTokens ?? 0;
      if (options.analytics !== false) {
        void import("@/lib/analytics.server").then(({ logUsage }) =>
          logUsage({
            uid: options.uid ?? null,
            feature: options.feature,
            model: candidate.modelId,
            inputTokens,
            outputTokens,
          }),
        );
      }
      console.log(
        `[assistant] req=${options.requestId ?? "none"} feature=${options.feature} provider=${candidate.provider} model=${candidate.modelId} tier=${selection.tier} size=${selection.sizeClass} latency=${latencyMs}ms in=${inputTokens} out=${outputTokens}`,
      );
      return {
        text: (result.text ?? "").trim(),
        model: candidate.modelId,
        provider: candidate.provider,
        tier: selection.tier,
        sizeClass: selection.sizeClass,
        inputTokens,
        outputTokens,
        latencyMs,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      const { kind, retryAfterSeconds } = noteProviderFailure(candidate.provider, lastError);

      // Quota/Auth errors should not be retried on the same provider,
      // and potentially stop the entire chain if it's a global config issue.
      if (kind === "auth") {
        console.error(`[assistant] auth failure on ${candidate.provider} - stopping chain`);
        break;
      }

      if (kind === "rate-limit") {
        console.warn(`[assistant] rate limited on ${candidate.provider} - falling back`);
        if (retryAfterSeconds && retryAfterSeconds > 30) {
           // If the wait is long, skip this provider for now
           continue;
        }
      }

      console.error(
        `[assistant] feature=${options.feature} provider=${candidate.provider} failed (${kind})`,
      );
    }
  }

  void import("@/lib/analytics.server").then(({ logError }) =>
    logError({
      uid: options.uid ?? null,
      source: `assistant:${options.feature}`,
      message: lastError,
    }),
  );
  throw new Error("BQ Sqwad AI could not complete that request. Please try again shortly.");
}

/**
 * Streaming entry point for live surfaces (chat, voice, live camera). Returns
 * the chosen chain so the caller can stream from the first provider and fail
 * over if it cannot even start.
 */
export async function streamAssistantSelection(input: {
  text: string;
  deep?: boolean;
  hasFile?: boolean;
  tier?: RoutingTier;
}): Promise<AssistantSelection> {
  return selectAssistant(input);
}
