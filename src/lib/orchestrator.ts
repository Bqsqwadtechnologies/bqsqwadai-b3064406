/**
 * BQ Sqwad AI orchestration layer (client-safe).
 *
 * Main chat, the companion, Live Voice, the Voice Tutor and Live Camera call
 * orchestrate() so device actions and workspace routing behave consistently.
 *
 * Order matters:
 *   1. Device commands — free, instant, never a model round trip.
 *   2. Division routing — send the request to the product that owns it.
 *   3. The model — everything else, with its own tools.
 *
 * Nothing here executes anything or spends anything. The server re-checks
 * every entitlement and credit before paid work runs.
 */
import {
  classifyCallRequest,
  parseDeviceIntent,
  type DeviceIntent,
} from "@/lib/device/intents";
import { routeRequest, type RequestRoute } from "@/lib/request-routing";

export type Orchestration = {
  id: string;
  timestamp: number;
} & (
  | { kind: "device"; intents: DeviceIntent[] }
  | { kind: "route"; route: RequestRoute }
  | { kind: "task"; objective: string }
  | { kind: "research"; question: string }
  | { kind: "clarify"; question: string }
  | { kind: "document"; text: string }
  | { kind: "image"; text: string; mode: "generate" | "edit" }
  | { kind: "model" }
);

/** Conjunctions people actually use when chaining two phone commands. */
const SPLIT = /\s+(?:and then|then|after that|and also|and)\s+/i;

const TASK_SIGNALS =
  /\b(research and (plan|summarize)|multi-step task|execute a plan|autonomous agent|research this topic|compare the options|deep analysis|investigate)\b/i;
const RESEARCH_SIGNALS =
  /\b(deep research|comprehensive analysis|detailed research|find all information about|detect contradictions in|identify uncertainty in|search multiple sources)\b/i;
const IMAGE_GEN_SIGNALS =
  /\b(generate|create|draw|paint|make|design|illustrate|wallpaper)\b.{0,20}\b(image|picture|photo|logo|illustration|graphic|art|wallpaper)\b/i;
const IMAGE_EDIT_SIGNALS =
  /\b(edit|change|remove|add|replace|touch up|enhance|upscale|brighter|sharper|background|sharpen|retouch)\b.{0,20}\b(image|picture|photo|background|object|subject)\b/i;
const DOC_SIGNALS =
  /\b(summarize|analyze|read|extract|inspect|explain|translate|improve|rewrite|check|proofread)\b.{0,20}\b(pdf|document|file|docx|csv|spreadsheet|xlsx|resume|cv|text|md|markdown)\b/i;
const CAPTION_SIGNALS =
  /\b(caption|instagram|tiktok|social media|write a caption|hashtags|post text)\b/i;

/**
 * Multi-step device commands are split into individual actions. A chain is
 * accepted only when every part is a recognised device command.
 */
export function parseDeviceSequence(input: string): DeviceIntent[] {
  const single = parseDeviceIntent(input);
  if (single) return [single];

  const parts = input
    .split(SPLIT)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length < 2 || parts.length > 4) return [];

  const intents: DeviceIntent[] = [];
  for (const part of parts) {
    const intent = parseDeviceIntent(part);
    if (!intent) return [];
    intents.push(intent);
  }
  return intents;
}

export function orchestrate(
  input: string,
  surface: "chat" | "companion",
  options: { hasAttachments?: boolean; recentText?: string } = {},
): Orchestration {
  const text = input.trim();
  const id = "req_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  const base = { id, timestamp: Date.now() };

  if (!text) return { ...base, kind: "model" };

  // Files need multimodal model handling, so never intercept them here.
  if (options.hasAttachments) return { ...base, kind: "model" };

  const intents = parseDeviceSequence(text);
  if (intents.length > 0) {
    return { ...base, kind: "device", intents };
  }

  const call = classifyCallRequest(text, { recentText: options.recentText });
  if (call.kind === "call") {
    return { ...base, kind: "device", intents: [call.intent] };
  }
  if (call.kind === "clarify") {
    return { ...base, kind: "clarify", question: call.question };
  }

  const route = routeRequest(text, surface);
  if (route) {
    if (route.kind === "studio_image") {
      return { ...base, kind: "image", text, mode: "generate" };
    }
    return { ...base, kind: "route", route };
  }

  const learningSignals =
    /\b(mathis|math|mathematics|solve|equation|calculus|algebra|geometry|physics|chemistry|biology|science|subject|lesson|tutor|homework)\b/i;
  if (learningSignals.test(text)) {
    return {
      ...base,
      kind: "route",
      route: {
        kind: "learning",
        reason: "Accessing the BQ Sqwad AI Life Mathis intelligence engine.",
      },
    };
  }

  if (IMAGE_GEN_SIGNALS.test(text)) {
    return { ...base, kind: "image", text, mode: "generate" };
  }
  if (IMAGE_EDIT_SIGNALS.test(text)) {
    return { ...base, kind: "image", text, mode: "edit" };
  }

  if (options.hasAttachments && DOC_SIGNALS.test(text)) {
    return { ...base, kind: "document", text };
  }

  if (CAPTION_SIGNALS.test(text)) {
    return {
      ...base,
      kind: "task",
      objective: "Generate captions for the provided content.",
    };
  }

  return { ...base, kind: "model" };
}
