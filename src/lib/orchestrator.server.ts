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

  const isImageGen = /\b(generate|create|make|draw|design)\b.{0,20}\b(image|picture|photo|logo|art)\b/i.test(text);
  const isImageEdit = /\b(edit|remove|change|enhance|upscale|sharpen|background)\b.{0,20}\b(image|picture|photo|background|object)\b/i.test(text);
  const isDoc = /\b(summarize|analyze|read|extract|explain|improve|rewrite)\b.{0,20}\b(pdf|document|file|docx|resume|cv)\b/i.test(text);
  const isResume = /\b(resume|cv|curriculum vitae)\b/i.test(text);

  // 1. Freshness check: Does it need web search?
  const needsSearch = 
    input.deep || 
    (/\b(latest|current|today|now|news|price|weather|score|live|recent|who is|what is|how is)\b/i.test(text) &&
    /\b(right now|currently|at the moment|at this time|today|this week)\b/i.test(text));

  // 2. File/Image check
  // ONLY trigger specialized tool steps if there is an actual file attachment,
  // or if the text is a high-confidence generation command.
  if (input.hasFile || isImageGen || isImageEdit) {
    if (isImageGen) {
       steps.push({ tool: "model", input: { prompt: input.text }, description: "Generating image..." });
       tier = "complex";
    } else if (isImageEdit) {
       steps.push({ tool: "vision", input: { text: input.text }, description: "Editing image..." });
       tier = "extreme";
    } else if (input.hasFile) {
      if (isResume) {
         steps.push({ tool: "file", input: { text: input.text }, description: "Processing resume..." });
         tier = "extreme";
      } else if (isDoc) {
         steps.push({ tool: "file", input: { text: input.text }, description: "Analyzing document..." });
         tier = "extreme";
      } else {
        steps.push({
          tool: input.text.includes("image") || input.text.includes("picture") ? "vision" : "file",
          input: { text: input.text },
          description: "Analyzing your content..."
        });
        tier = "extreme";
      }
    }
  }

  // 3. Search step
  if (needsSearch && steps.length === 0) {
    steps.push({
      tool: "search",
      input: { query: input.text },
      description: "Checking the latest information..."
    });
    tier = input.deep ? "research" : "complex";
  }

  // 4. Calculator check (basic exact arithmetic)
  if (/\b(\d+[\+\-\*\/]\d+|square root of|calculate|sum of)\b/i.test(text) && steps.length === 0) {
    steps.push({
      tool: "calculator",
      input: { expression: text },
      description: "Calculating..."
    });
  }

  // Final generation step
  if (steps.length === 0) {
    steps.push({
      tool: "model",
      input: { prompt: input.text },
      description: "Working on your answer..."
    });
  }

  return { steps, tier };
}
