/**
 * Audio, speech and prompt-fidelity directives for the AI Video Generator.
 *
 * The video engine can render synchronised audio (speech, music, effects), but
 * only when the instruction asks for it explicitly. This module reads what the
 * user actually asked for, extracts any dialogue verbatim, and turns it into
 * directives appended to every shot so the finished video is not silently
 * stripped of the requested speech or music.
 */

export type AudioIntent = {
  wantsSpeech: boolean;
  wantsMusic: boolean;
  wantsSfx: boolean;
  /** Lines the user asked to be spoken, exactly as written. */
  dialogue: string[];
};

const SPEECH_WORDS =
  /\b(talk(?:ing|s)?|speak(?:ing|s)?|says?|said|saying|narrat(?:e|es|ing|ion|or)|voice[- ]?over|voiceover|dialogue|dialog|monologue|presenter|spoken|announce(?:r|s|ment)?|reads? out|tells?)\b/i;
const MUSIC_WORDS =
  /\b(music|soundtrack|score|song|beat|melody|instrumental|background music|jingle)\b/i;
const SFX_WORDS =
  /\b(sound effects?|sfx|sound design|whoosh|ambience|ambient sound|foley|audio)\b/i;
const SILENT_WORDS = /\b(silent|no audio|no sound|mute[d]?|without sound|no music)\b/i;

/** Pull out quoted lines and "says: …" lines, keeping the user's exact words. */
function extractDialogue(prompt: string): string[] {
  const lines: string[] = [];
  const quoted = prompt.match(/["“”'‘’]([^"“”]{3,300})["“”]/g) ?? [];
  for (const raw of quoted) {
    const inner = raw.replace(/^["“”'‘’]|["“”'‘’]$/g, "").trim();
    if (inner.length >= 3) lines.push(inner);
  }
  if (lines.length === 0) {
    // No quoted speech: fall back to "says: …" style instructions.
    const spoken =
      prompt.match(/(?:says?|saying|narrat(?:es|ion)?|voice[- ]?over)\s*:\s*([^\n]{3,300})/gi) ??
      [];
    for (const raw of spoken) {
      const inner = raw
        .split(":")
        .slice(1)
        .join(":")
        .trim()
        .replace(/^["“”'‘’]|["“”'‘’]$/g, "");
      if (inner.length >= 3 && !lines.includes(inner)) lines.push(inner);
    }
  }
  return lines.slice(0, 6);
}

export function detectAudioIntent(prompt: string): AudioIntent {
  const dialogue = extractDialogue(prompt);
  if (SILENT_WORDS.test(prompt) && dialogue.length === 0) {
    return { wantsSpeech: false, wantsMusic: false, wantsSfx: false, dialogue: [] };
  }
  return {
    wantsSpeech: SPEECH_WORDS.test(prompt) || dialogue.length > 0,
    wantsMusic: MUSIC_WORDS.test(prompt),
    wantsSfx: SFX_WORDS.test(prompt),
    dialogue,
  };
}

export function wantsAudio(intent: AudioIntent): boolean {
  return intent.wantsSpeech || intent.wantsMusic || intent.wantsSfx;
}

/** Directives appended to every shot: audio first, then prompt fidelity. */
export function audioDirective(intent: AudioIntent): string {
  const parts: string[] = [];
  if (intent.wantsSpeech) {
    parts.push(
      "Include synchronised spoken audio with natural lip-sync and clear, well-mixed dialogue.",
    );
    if (intent.dialogue.length > 0) {
      parts.push(
        `The spoken words must be exactly these lines, verbatim, in this order: ${intent.dialogue
          .map((line) => `"${line}"`)
          .join(" then ")}. Do not invent different words.`,
      );
    }
  }
  if (intent.wantsMusic)
    parts.push("Include a fitting background music track, mixed under any speech.");
  if (intent.wantsSfx) parts.push("Include realistic diegetic sound effects and ambience.");
  if (parts.length === 0) return "";
  return `\n\nAUDIO: ${parts.join(" ")}`;
}

/**
 * Keep the render faithful to the brief: named surfaces, objects, places,
 * colours and actions must survive into the video.
 */
export function fidelityDirective(prompt: string): string {
  const subjects =
    /\b(sand|beach|desert|snow|grass|water|ocean|forest|city|street|studio|office|mountain|road|rain|night|sunrise|sunset)\b/gi;
  const found = Array.from(
    new Set((prompt.match(subjects) ?? []).map((w) => w.toLowerCase())),
  ).slice(0, 8);
  const anchor =
    found.length > 0
      ? ` These elements must literally appear and must not be substituted: ${found.join(", ")}.`
      : "";
  return `\n\nACCURACY: Follow the brief literally. Keep every object, surface, location, action, colour and relationship exactly as described, and do not replace them with similar-looking alternatives.${anchor}`;
}

/** Build the instruction actually sent to the engine for a whole request. */
export function buildVideoInstruction(prompt: string): {
  instruction: string;
  intent: AudioIntent;
} {
  const intent = detectAudioIntent(prompt);
  return {
    instruction: `${prompt}${audioDirective(intent)}${fidelityDirective(prompt)}`,
    intent,
  };
}
