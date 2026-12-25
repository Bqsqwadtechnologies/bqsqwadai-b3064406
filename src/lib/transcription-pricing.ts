/** Voice transcription price: 0.00001 credits per started 30 seconds. */
export const TRANSCRIPTION_CREDITS_PER_30S = 0.00001;

export function transcriptionCredits(durationSeconds: number): number {
  const seconds = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 1;
  return Math.round(Math.max(1, Math.ceil(seconds / 30)) * TRANSCRIPTION_CREDITS_PER_30S * 100_000) / 100_000;
}

/** Duration from a PCM WAV header, falling back to 16 kHz mono 16-bit. */
export function wavDurationSeconds(bytes: Uint8Array): number {
  if (bytes.byteLength < 44) return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const byteRate = view.getUint32(28, true) || 32_000;
  const dataBytes = view.getUint32(40, true) || bytes.byteLength - 44;
  return Math.max(1, Math.ceil(Math.min(dataBytes, bytes.byteLength - 44) / byteRate));
}
