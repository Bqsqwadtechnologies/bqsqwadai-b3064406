/**
 * Central request router (client-safe).
 *
 * One place that decides which BQ Sqwad AI division a request belongs to, so
 * every chat surface behaves the same way:
 *
 *  - device commands  → the Device Action Engine (already handled upstream by
 *    `parseDeviceIntent`, which always takes priority over this router)
 *  - companion        → the EXISTING Loneliness AI companion section
 *  - learning         → the EXISTING Learning section (no learning mode is ever
 *    created inside general chat or the companion)
 *  - studio / video   → the EXISTING AI Studio, paid from the main credit wallet
 *  - normal chat      → nothing to route; the model answers
 *
 * This module only classifies text. Entitlements and credits are checked by the
 * card that renders the outcome, and the server re-checks both before anything
 * actually runs.
 */

export type RouteKind =
  | "companion"
  | "advice"
  | "general"
  | "learning"
  | "studio_image"
  | "studio_music"
  | "studio_video";

export type RequestRoute = {
  kind: RouteKind;
  /** Short, honest sentence shown above the routing card. */
  reason: string;
};

const COMPANION_PATTERNS = [
  /\b(switch|change|take me|go|move)\b.{0,20}\bcompanion\b/i,
  /\bcompanion (mode|section|chat)\b/i,
  /\b(talk|speak|chat) (to|with) (my )?companion\b/i,
  /\bloneliness ai\b/i,
  /\bi (feel|am) (so )?(lonely|alone)\b/i,
];

const GENERAL_PATTERNS = [
  /\b(exit|leave|quit|close|stop)\b.{0,20}\bcompanion\b/i,
  /\b(switch|go) (back )?to (the )?(main|normal|general) (ai|chat|assistant)\b/i,
];

const LEARNING_PATTERNS = [
  /\b(teach|tutor|lesson|lessons|homework|quiz|exam|revision|syllabus|curriculum)\b/i,
  /\b(help me (study|learn|revise))\b/i,
  /\b(learning (mode|section|platform))\b/i,
  /\bstudy (plan|schedule)\b/i,
];

/**
 * Advice is its own product (Life Mathis) — deliberately NOT the same thing as
 * Learning, and never mixed with it.
 */
const ADVICE_PATTERNS = [
  /\bi need (some )?advice\b/i,
  /\b(give|need|want) (me )?(your )?(wisdom|guidance|counsel)\b/i,
  /\badvice mode\b/i,
  /\blife (advice|matters|mathis)\b/i,
  /\bwhat should i do about my (life|marriage|career|family)\b/i,
];

const VIDEO_PATTERNS = [
  /\b(make|create|generate|produce|render)\b.{0,30}\bvideo\b/i,
  /\bvideo (generator|generation)\b/i,
  /\bavatar video\b/i,
  /\b(animate|turn).{0,20}\b(this|my)? ?(photo|image) into a video\b/i,
];

const MUSIC_PATTERNS = [
  /\b(make|create|generate|compose|produce|write)\b.{0,30}\b(song|music|track|beat|melody|instrumental|jingle)\b/i,
  /\bmusic (studio|generator)\b/i,
];

const IMAGE_EDIT_PATTERNS = [
  /\b(remove|erase|delete)\b.{0,20}\b(background|object|watermark)\b/i,
  /\b(edit|retouch|upscale|enhance)\b.{0,20}\b(photo|image|picture)\b/i,
];

function match(patterns: RegExp[], text: string) {
  return patterns.some((pattern) => pattern.test(text));
}

/**
 * Classify one user message. Returns null when nothing needs routing — the
 * overwhelming majority of messages, which simply go to the model.
 */
export function routeRequest(input: string, currentSurface: "chat" | "companion"): RequestRoute | null {
  const text = input.trim();
  if (!text || text.length > 400) return null;

  if (currentSurface === "companion" && match(GENERAL_PATTERNS, text)) {
    return { kind: "general", reason: "Taking you back to the main BQ Sqwad AI chat." };
  }
  if (currentSurface === "chat" && match(COMPANION_PATTERNS, text)) {
    return {
      kind: "companion",
      reason: "That belongs with your AI companion — it has its own space and its own plan.",
    };
  }
  if (match(VIDEO_PATTERNS, text)) {
    return {
      kind: "studio_video",
      reason: "Video generation runs in the AI Studio and is paid from your main credits.",
    };
  }
  if (match(MUSIC_PATTERNS, text)) {
    return {
      kind: "studio_music",
      reason: "Music generation runs in the AI Studio and is paid from your main credits.",
    };
  }
  if (match(IMAGE_EDIT_PATTERNS, text)) {
    return {
      kind: "studio_image",
      reason: "Image editing runs in the AI Studio and is paid from your main credits.",
    };
  }
  if (match(LEARNING_PATTERNS, text)) {
    return {
      kind: "learning",
      reason: "Teaching and study work lives in the Learning section, which has its own plans.",
    };
  }
  if (match(ADVICE_PATTERNS, text)) {
    return {
      kind: "advice",
      reason: "Advice has its own space in BQ Sqwad AI, with its own verified access.",
    };
  }
  return null;
}

/** Rough minimum credit cost used only to warn before opening the Studio. */
export const ROUTE_MIN_CREDITS: Partial<Record<RouteKind, number>> = {
  studio_video: 35,
  studio_music: 15,
  studio_image: 10,
};