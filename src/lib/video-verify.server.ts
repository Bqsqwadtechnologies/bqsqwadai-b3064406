/**
 * Playability check for generated video bytes.
 *
 * A provider can return HTTP 200 with an error page, a truncated upload or an
 * empty file. Handing that to the user as a finished video — and charging for
 * it — would be dishonest, so every generated MP4 is verified before it is
 * stored and before credits are settled.
 */

export type VideoCheck = { ok: true } | { ok: false; reason: string };

const MIN_BYTES = 20_000;

/** Verifies the bytes really are an MP4/ISO-BMFF container of plausible size. */
export function verifyMp4(bytes: Uint8Array): VideoCheck {
  if (bytes.length < MIN_BYTES) {
    return {
      ok: false,
      reason: `the video file came back too small to play (${bytes.length} bytes)`,
    };
  }
  // ISO base media files carry an "ftyp" box within the first few boxes.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 64));
  if (!head.includes("ftyp")) {
    if (head.trimStart().startsWith("<") || head.includes("{")) {
      return { ok: false, reason: "the video service returned an error page instead of a video" };
    }
    return { ok: false, reason: "the returned file is not a playable MP4 video" };
  }
  return { ok: true };
}
