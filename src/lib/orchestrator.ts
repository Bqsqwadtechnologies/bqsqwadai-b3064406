/**
 * BQ Sqwad AI orchestration layer (client-safe).
 *
 * ONE place every AI surface asks: "what does this person actually want?"
 * Main chat, the companion, Live Voice, the Voice Tutor and Live Camera all
 * call `orchestrate()` so a torch command, a request for advice and a request
 * for a song behave identically everywhere.
 *
 * Order matters and is deliberate:
 *   1. device commands  — free, instant, never a model round trip
 *   2. division routing — send the request to the product that owns it
 *   3. the model        — everything else, with its tools
 *
 * Nothing here executes anything or spends anything: execution happens in the
 * Device Action Engine, and every entitlement and credit is re-checked on the
 * server before any paid work runs.
 */
import { classifyCallRequest, parseDeviceIntent, type DeviceIntent } from "@/lib/device/intents";
import { routeRequest, type RequestRoute } from "@/lib/request-routing";

export type Orchestration = {
  id: string;
  timestamp: number;
} & (
  /** One or more device actions, to be executed in the given order. */
  | { kind: "device"; intents: DeviceIntent[] }
  /** Belongs to another BQ Sqwad AI division. */
  | { kind: "route"; route: RequestRoute }
  /** Multi-step objective for the agent (e.g. "research and plan"). */
  | { kind: "task"; objective: string }
  /** Request requiring professional research. */
  | { kind: "research"; question: string }
  /** Sensitive action, unclear wording: ask before doing anything. */
  | { kind: "clarify"; question: string }
  /** Document analysis intent. */
  | { kind: "document"; text: string }
  /** Image generation/editing intent. */
  | { kind: "image"; text: string; mode: "generate" | "edit" }
  /** Video generation intent. */
  | { kind: "video"; text: string }
  /** Storyboard/cartoon production intent. */
  | { kind: "cartoon"; text: string }
  /** Normal AI: let the model answer, with its own tools. */
  | { kind: "model" }
);


/** Conjunctions people actually use when chaining two phone commands. */
const SPLIT = /\s+(?:and then|then|after that|and also|and)\s+/i;
const CREATIVE_MODES = ["studio_image", "studio_music", "studio_video"];

/**
 * Multi-step device commands ("turn on my torch and open Maps") are split into
 * their individual actions. A chain is only accepted when EVERY part is a
 * recognised device command — otherwise the whole sentence goes to the model, so
 * we never silently drop half of what the user asked for.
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

const TASK_SIGNALS = /\b(research and (plan|summarize)|multi-step task|execute a plan|autonomous agent|research this topic|compare the options|deep analysis|investigate)\b/i;
const RESEARCH_SIGNALS = /\b(deep research|comprehensive analysis|detailed research|find all information about|detect contradictions in|identify uncertainty in|search multiple sources)\b/i;
const IMAGE_GEN_SIGNALS = /\b(generate|create|draw|paint|make|design|illustrate|wallpaper)\b.{0,20}\b(image|picture|photo|logo|illustration|graphic|art|wallpaper)\b/i;
const IMAGE_EDIT_SIGNALS = /\b(edit|change|remove|add|replace|touch up|enhance|upscale|brighter|sharper|background|sharpen|retouch)\b.{0,20}\b(image|picture|photo|background|object|subject)\b/i;
const VIDEO_SIGNALS = /\b(generate|create|make|produce|render|animate)\b.{0,20}\b(video|clip|movie|film)\b/i;
const CARTOON_SIGNALS = /\b(produce|make|create|generate|animate|storyboard)\b.{0,20}\b(cartoon|animation|episode|storyboard|mission)\b/i;
const DOC_SIGNALS = /\b(summarize|analyze|read|extract|inspect|explain|translate|improve|rewrite|check|proofread)\b.{0,20}\b(pdf|document|file|docx|csv|spreadsheet|xlsx|resume|cv|text|md|markdown)\b/i;
const CAPTION_SIGNALS = /\b(caption|instagram|tiktok|social media|write a caption|hashtags|post text)\b/i;

export function orchestrate(
  input: string,
  surface: "chat" | "companion",
  options: { hasAttachments?: boolean; recentText?: string } = {},
): Orchestration {
  const text = input.trim();
  const id = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const timestamp = Date.now();

  const base = { id, timestamp };

  if (!text) return { ...base, kind: "model" };

  // A message with files is a vision/file-analysis request: the model needs to
  // see it, so never intercept it here.
  if (options.hasAttachments) return { ...base, kind: "model" };

  // 1. Device Commands: Torch, Calls, Maps, etc.
  const intents = parseDeviceSequence(text);
  if (intents.length > 0) {
    // Torch commands in Live Camera don't need a model round trip.
    // The assistant will speak the result from handleSpokenDeviceCommand.
    return { ...base, kind: "device", intents };
  }


  // 2. Keyword-based intent classification: Only if NO attachments.
  // When attachments are present, we ALWAYS route to "model" to allow
  // the server-side orchestrator to handle multimodal tool selection.
  if (options.hasAttachments) return { ...base, kind: "model" };




  // A call is only ever placed from a clear, complete request. Anything
  // borderline asks the user first instead of hijacking the conversation.
  const call = classifyCallRequest(text, { recentText: options.recentText });
  if (call.kind === "call") return { ...base, kind: "device", intents: [call.intent] };
  if (call.kind === "clarify") return { ...base, kind: "clarify", question: call.question };

  const route = routeRequest(text, surface);
  if (route) {
    if (CREATIVE_MODES.includes(route.kind)) {
      if (route.kind === "studio_video") return { ...base, kind: "video", text };
      if (route.kind === "studio_image") return { ...base, kind: "image", text, mode: "generate" };
    }
    // High-priority routing for Learning, Advice, etc.
    return { ...base, kind: "route", route };
  }

  // Explicit route for AI Life Mathis / Subject Intelligence
  const learningSignals = /\b(mathis|math|mathematics|solve|equation|calculus|algebra|geometry|physics|chemistry|biology|science|subject|lesson|tutor|homework)\b/i;
  if (learningSignals.test(text)) {
    return { ...base, kind: "route", route: { kind: "learning", reason: "Accessing the BQ Sqwad AI Life Mathis intelligence engine." } };
  }

  // Integrated AI Workspace intents
  const lower = text.toLowerCase();
  
  // Creative intents (images/videos) can be classification-heavy
  if (IMAGE_GEN_SIGNALS.test(text)) return { ...base, kind: "image", text, mode: "generate" };
  if (IMAGE_EDIT_SIGNALS.test(text)) {
    return { ...base, kind: "image", text, mode: "edit" };
  }
  if (VIDEO_SIGNALS.test(text)) return { ...base, kind: "video", text };
  if (CARTOON_SIGNALS.test(text)) return { ...base, kind: "cartoon", text };

  // Document analysis MUST have an attachment to trigger the specialized route
  // "Summarize this" without a file is just a conversation about summarization.
  if (options.hasAttachments && DOC_SIGNALS.test(text)) {
    return { ...base, kind: "document", text };
  }
  
  if (CAPTION_SIGNALS.test(text)) return { ...base, kind: "task", objective: "Generate captions for the provided content." };

  // Fallback: if no specific device/creative intent matches, always route to model.
  // Never drop a message or hijack normal text chat.
  return { ...base, kind: "model" };
}
