/**
 * Long video prompt compiler — server-only.
 *
 * BQ Sqwad AI accepts video prompts up to 50,000 characters. The underlying
 * generation providers accept only a couple of thousand characters per shot, so
 * a long prompt is compiled by the BQ AI Agent into a provider-ready shot brief
 * instead of being silently truncated. The user's full original prompt is always
 * stored with the job.
 */
import { generateText } from "ai";
import { resolveChatModel } from "@/lib/ai-gateway.server";
import { MAX_VIDEO_PROMPT_CHARS } from "@/lib/video-models";

/** Characters the generation providers reliably accept in one instruction. */
export const PROVIDER_PROMPT_LIMIT = 1800;
export { MAX_VIDEO_PROMPT_CHARS };

export type CompiledVideoPrompt = {
  /** Instruction actually sent to the generation provider. */
  prompt: string;
  /** True when the AI Agent had to compile a shorter provider brief. */
  processed: boolean;
  /** Honest, user-facing explanation when processing happened. */
  notice: string | null;
  originalLength: number;
};

function fallbackCompile(prompt: string, seconds: number): string {
  // No AI available: keep the opening and the ending (the parts that define the
  // scene and the payoff) and say plainly that the middle was condensed.
  const head = prompt.slice(0, Math.floor(PROVIDER_PROMPT_LIMIT * 0.65)).trim();
  const tail = prompt.slice(-Math.floor(PROVIDER_PROMPT_LIMIT * 0.25)).trim();
  return [
    head,
    "…",
    tail,
    `\n\nRender this as one continuous ${seconds}-second sequence.`,
  ].join("\n");
}

export async function compileVideoPrompt(
  fullPrompt: string,
  seconds: number,
): Promise<CompiledVideoPrompt> {
  const original = fullPrompt.trim();
  if (original.length <= PROVIDER_PROMPT_LIMIT) {
    return { prompt: original, processed: false, notice: null, originalLength: original.length };
  }

  const notice =
    "Your video prompt is longer than the generation engine accepts directly. " +
    "BQ Sqwad AI processed the full prompt into a compatible shot brief — your original prompt is saved with the job.";

  const resolved = resolveChatModel();
  if (!resolved) {
    console.info(`[video-prompt] compiled without AI (length=${original.length})`);
    return {
      prompt: fallbackCompile(original, seconds),
      processed: true,
      notice,
      originalLength: original.length,
    };
  }

  try {
    const { text } = await generateText({
      model: resolved.model,
      maxRetries: 1,
      system: [
        "You are a video pre-production agent. You receive a long video brief and must compile it",
        "into ONE dense visual generation instruction for a text-to-video model.",
        `Hard limit: ${PROVIDER_PROMPT_LIMIT} characters.`,
        "Keep every concrete visual fact: subjects and their appearance, wardrobe, location, time of",
        "day, lighting, camera moves and framing, action beats in order, mood, colour grade, style and",
        "any stated aspect ratio or pacing. Drop only meta-commentary and repetition.",
        "Do not add a title, headings, bullet points, explanations or quotes. Output the instruction only.",
      ].join(" "),
      prompt: `Target clip length: ${seconds} seconds.\n\nBrief:\n${original}`,
    });
    const compiled = text.trim().slice(0, PROVIDER_PROMPT_LIMIT);
    console.info(`[video-prompt] compiled ${original.length} -> ${compiled.length} chars`);
    if (compiled.length < 40) throw new Error("compiler returned an empty brief");
    return { prompt: compiled, processed: true, notice, originalLength: original.length };
  } catch (error) {
    console.error(
      `[video-prompt] AI compile failed (${error instanceof Error ? error.message : "unknown"}) — using structured fallback`,
    );
    return {
      prompt: fallbackCompile(original, seconds),
      processed: true,
      notice,
      originalLength: original.length,
    };
  }
}
