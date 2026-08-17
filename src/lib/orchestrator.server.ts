/**
 * Server-side BQ Sqwad AI Orchestrator.
 * Handles tool selection, planning, and multi-step verification.
 */
import { DeviceIntent } from "@/lib/device/intents";
import { RequestRoute } from "@/lib/request-routing";
import { RoutingTier } from "@/lib/ai-models.server";

export type OrchestrationState = 
  | "IDLE" 
  | "UNDERSTANDING" 
  | "SELECTING_TOOL" 
  | "SEARCHING" 
  | "ANALYZING_FILE" 
  | "ANALYZING_IMAGE" 
  | "CALCULATING" 
  | "GENERATING" 
  | "VERIFYING" 
  | "COMPLETED" 
  | "FAILED";

export interface OrchestrationPlan {
  steps: Array<{
    tool: "search" | "vision" | "file" | "calculator" | "model" | "device";
    input: any;
    description: string;
  }>;
  tier: RoutingTier;
}

/**
 * Intelligent Intent Detection & Tool Selection.
 * Determines if a request needs search, file analysis, or direct model response.
 */
export async function planOrchestration(input: {
  text: string;
  hasFile?: boolean;
  history?: string;
  deep?: boolean;
}): Promise<OrchestrationPlan> {
  const text = input.text.toLowerCase();
  const steps: OrchestrationPlan["steps"] = [];
  let tier: RoutingTier = "normal";


  // 1. Freshness check: Does it need web search?
  const needsSearch = 
    input.deep || 
    /\b(latest|current|today|now|news|price|weather|score|live|recent|who is|what is|how is)\b/i.test(text) &&
    /\b(right now|currently|at the moment|at this time|today|this week)\b/i.test(text);


  // 2. File/Image check
  if (input.hasFile) {
    steps.push({
      tool: input.text.includes("image") || input.text.includes("picture") ? "vision" : "file",
      input: { text: input.text },
      description: "Analyzing your content..."
    });
    tier = "extreme";
  }

  // 3. Search step
  if (needsSearch) {
    steps.push({
      tool: "search",
      input: { query: input.text },
      description: "Checking the latest information..."
    });
    tier = input.deep ? "research" : "complex";
  }

  // 4. Calculator check (basic exact arithmetic)
  if (/\b(\d+[\+\-\*\/]\d+|square root of|calculate|sum of)\b/i.test(text)) {
    steps.push({
      tool: "calculator",
      input: { expression: text },
      description: "Calculating..."
    });
  }

  // Final generation step
  steps.push({
    tool: "model",
    input: { prompt: input.text },
    description: "Working on your answer..."
  });

  return { steps, tier };
}
