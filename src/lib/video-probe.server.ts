/**
 * Server-side video metadata inspection.
 *
 * Billing must never trust a duration sent by the browser, so the server reads
 * the stored file itself and derives the exact duration in seconds. Only small
 * ranges of the object are read (the header, and the tail when the index sits
 * at the end), so a 400 MB upload is never pulled into memory.
 */
import { storageAuthHeaders, storageObjectUrl } from "@/lib/studio.server";

export type ProbedVideo = {
  seconds: number;
  container: "mp4" | "webm";
};

const HEAD_BYTES = 2 * 1024 * 1024;
const TAIL_BYTES = 6 * 1024 * 1024;

function readU32(b: Uint8Array, i: number): number {
  return ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
}

function readU64(b: Uint8Array, i: number): number {
  return readU32(b, i) * 2 ** 32 + readU32(b, i + 4);
}

function indexOfAscii(bytes: Uint8Array, text: string, from = 0): number {
  const needle = [...text].map((c) => c.charCodeAt(0));
  outer: for (let i = from; i <= bytes.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (bytes[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/** MP4 / MOV: read timescale + duration out of the `mvhd` box. */
export function probeMp4Seconds(bytes: Uint8Array): number | null {
  let at = 0;
  for (;;) {
    const i = indexOfAscii(bytes, "mvhd", at);
    if (i < 0) return null;
    at = i + 4;
    const version = bytes[i + 4];
    try {
      if (version === 1) {
        const timescale = readU32(bytes, i + 24);
        const duration = readU64(bytes, i + 28);
        if (timescale > 0 && duration > 0) return duration / timescale;
      } else {
        const timescale = readU32(bytes, i + 16);
        const duration = readU32(bytes, i + 20);
        if (timescale > 0 && duration > 0) return duration / timescale;
      }
    } catch {
      /* keep scanning */
    }
  }
}

/** WebM / Matroska: Duration (0x4489) in TimecodeScale (0x2AD7B1) units. */
export function probeWebmSeconds(bytes: Uint8Array): number | null {
  let timecodeScale = 1_000_000;
  const scaleAt = indexOfAscii(
    bytes,
    String.fromCharCode(0x2a, 0xd7, 0xb1),
  );
  if (scaleAt >= 0) {
    const len = bytes[scaleAt + 3] ?? 0;
    const size = len & 0x7f;
    if (size >= 1 && size <= 8) {
      let value = 0;
      for (let k = 0; k < size; k += 1) value = value * 256 + (bytes[scaleAt + 4 + k] ?? 0);
      if (value > 0) timecodeScale = value;
    }
  }
  const durAt = indexOfAscii(bytes, String.fromCharCode(0x44, 0x89));
  if (durAt < 0) return null;
  const sizeByte = bytes[durAt + 2] ?? 0;
  const size = sizeByte & 0x7f;
  const start = durAt + 3;
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, Math.max(4, size));
  let scaled: number | null = null;
  try {
    if (size === 4) scaled = view.getFloat32(0);
    else if (size === 8) scaled = view.getFloat64(0);
  } catch {
    scaled = null;
  }
  if (scaled === null || !Number.isFinite(scaled) || scaled <= 0) return null;
  return (scaled * timecodeScale) / 1_000_000_000;
}

export function probeVideoSeconds(bytes: Uint8Array): ProbedVideo | null {
  const mp4 = probeMp4Seconds(bytes);
  if (mp4 && mp4 > 0) return { seconds: mp4, container: "mp4" };
  const webm = probeWebmSeconds(bytes);
  if (webm && webm > 0) return { seconds: webm, container: "webm" };
  return null;
}

async function readRange(path: string, range: string): Promise<Uint8Array | null> {
  const res = await fetch(storageObjectUrl(path), {
    headers: { ...storageAuthHeaders(), range },
  });
  if (!res.ok && res.status !== 206) return null;
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Inspect a stored upload and return its exact duration. Reads the header
 * first; MP4 files written with the index at the end also need a tail read.
 */
export async function probeStoredVideo(
  path: string,
  sizeBytes: number,
): Promise<ProbedVideo | null> {
  const head = await readRange(path, `bytes=0-${Math.min(HEAD_BYTES, Math.max(1, sizeBytes)) - 1}`);
  if (head) {
    const probed = probeVideoSeconds(head);
    if (probed) return probed;
  }
  if (sizeBytes > HEAD_BYTES) {
    const start = Math.max(0, sizeBytes - TAIL_BYTES);
    const tail = await readRange(path, `bytes=${start}-${sizeBytes - 1}`);
    if (tail) {
      const probed = probeVideoSeconds(tail);
      if (probed) return probed;
    }
  }
  return null;
}
