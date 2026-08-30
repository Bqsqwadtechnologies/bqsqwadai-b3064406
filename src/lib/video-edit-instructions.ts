/**
 * Turns an editor operation plus the user's own words into one explicit
 * instruction for the render engine. Kept separate from the server engine so
 * both the editor UI and tests can read the exact wording that will be used.
 */

export function clock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

const OPERATION_TEXT: Record<string, string> = {
  "replace-background-text":
    "Replace the background of the scene with the described setting while keeping the subject, framing and motion intact",
  "replace-background-video":
    "Replace the background with the supplied background footage while keeping the subject, framing and motion intact",
  "generate-background":
    "Generate a new background that matches the described mood and composite the existing subject into it",
  "remove-object": "Remove the described object cleanly and fill the area so the result looks natural",
  "enhance-scene":
    "Enhance the scene: improve lighting, colour balance and sharpness without changing the content",
  "auto-edit":
    "Automatically improve the clip: tighten pacing, balance colour and audio, and keep the story clear",
};

export function buildEditInstruction(input: {
  operation: string;
  detail: string;
  sourceName: string;
  totalSeconds: number;
  trimStart: number;
  trimEnd: number;
}): string {
  const base = OPERATION_TEXT[input.operation] ?? "Edit the clip as described";
  const detail = input.detail.trim();
  const trimmed =
    input.trimStart > 0 || input.trimEnd < input.totalSeconds
      ? `Use only the section from ${clock(input.trimStart)} to ${clock(input.trimEnd)} of the ${clock(
          input.totalSeconds,
        )} source video.`
      : `Use the full ${clock(input.totalSeconds)} source video.`;

  return [
    `Edit the uploaded video "${input.sourceName}".`,
    `${base}.`,
    detail ? `User instruction: ${detail}` : "",
    trimmed,
    "Keep the original pacing and audio intelligible. Do not add captions, logos or watermarks that were not requested.",
  ]
    .filter(Boolean)
    .join(" ");
}
