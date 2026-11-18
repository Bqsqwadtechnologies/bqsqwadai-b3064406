/**
 * Decides whether a chat message is asking for a NEW image to be produced.
 * Text tasks about an image (captions, descriptions, prompts, reviews) are not.
 */
const MAKE = "(?:generate|create|draw|make|design|render|paint|produce)";
const VISUAL = "(?:image|picture|photo|illustration|artwork|poster|logo|wallpaper|graphic)s?";
const TEXT_TASK =
  /\b(?:caption|captions|description|describe|prompt|prompts|alt[- ]?text|title|headline|hashtags?|bio|copy|text|story|poem|post|tweet|review|critique|feedback|analy[sz]e|analysis|summary|summari[sz]e|explain|list|ideas?)\b\s+(?:for|about|of|on|from|to)\s+(?:this|that|the|my|an?|these|those)?\s*\w*\s*\b(?:image|picture|photo|illustration|artwork|poster|logo|wallpaper|graphic)s?\b/i;

export function wantsImageGeneration(text: string): boolean {
  const t = text.slice(0, 4000);
  if (TEXT_TASK.test(t)) return false;
  return (
    new RegExp(`\\b${MAKE}\\b[\\s\\S]{0,100}\\b${VISUAL}\\b`, "i").test(t) ||
    new RegExp(`\\b${VISUAL}\\b[\\s\\S]{0,100}\\b${MAKE}\\b`, "i").test(t)
  );
}

/** Paid image generations allowed in one chat turn. */
export const MAX_IMAGES_PER_TURN = 1;
