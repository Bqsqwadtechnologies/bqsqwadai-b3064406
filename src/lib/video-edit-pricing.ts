/**
 * Authoritative BQ Sqwad AI VIDEO EDITING pricing and limits.
 *
 * This is deliberately SEPARATE from video GENERATION pricing
 * (`video-pricing.ts`). Editing works on a video the user already owns, so it
 * is charged on the video's real detected duration, never on export time,
 * file size, processing time or number of edits.
 *
 * Client-safe: the Studio UI and the server both read these values, so the
 * price shown can never differ from the price charged.
 */

export type EditQuality = "standard" | "hd" | "2k" | "4k";

export const VIDEO_EDIT_QUALITY_IDS: EditQuality[] = ["standard", "hd", "2k", "4k"];

/** Credits charged per second of the uploaded video, per output quality. */
export const VIDEO_EDIT_RATES: Record<EditQuality, number> = {
  standard: 4,
  hd: 5.5,
  "2k": 6.5,
  "4k": 8,
};

export const VIDEO_EDIT_QUALITY_LABEL: Record<EditQuality, string> = {
  standard: "Standard",
  hd: "1080p",
  "2k": "2K",
  "4k": "4K Ultra HD",
};

export const VIDEO_EDIT_QUALITY_NOTE: Record<EditQuality, string> = {
  standard: "Fastest edit, everyday quality",
  hd: "Sharper detail, cleaner motion",
  "2k": "High detail for large screens",
  "4k": "Maximum detail and clarity",
};

/** Longest existing video the editing pipeline processes reliably today. */
export const VIDEO_EDIT_MAX_SECONDS = 300;

/** Largest source file the upload pipeline accepts (browser → storage). */
export const VIDEO_EDIT_MAX_BYTES = 400 * 1024 * 1024;

/** Containers the processing service can actually read. */
export const VIDEO_EDIT_ACCEPTED_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
] as const;

export function isAcceptedVideoType(mimeType: string, fileName = ""): boolean {
  const type = (mimeType || "").toLowerCase();
  if ((VIDEO_EDIT_ACCEPTED_TYPES as readonly string[]).includes(type)) return true;
  return /\.(mp4|m4v|mov|webm)$/i.test(fileName);
}

export function normaliseEditQuality(value: unknown): EditQuality {
  switch (String(value ?? "").toLowerCase()) {
    case "standard":
    case "sd":
      return "standard";
    case "2k":
    case "qhd":
      return "2k";
    case "4k":
    case "ultra":
      return "4k";
    default:
      return "hd";
  }
}

/** Live editing rate; `rates` comes from the authoritative configuration. */
export function videoEditingRate(
  quality: EditQuality,
  rates?: Partial<Record<EditQuality, number>>,
): number {
  const live = rates?.[quality];
  if (typeof live === "number" && live > 0) return live;
  return VIDEO_EDIT_RATES[quality] ?? VIDEO_EDIT_RATES.hd;
}

/**
 * Shared rounding rule — used identically on the client and the server so the
 * estimate and the charge always match: exact seconds × rate, kept to two
 * decimals (277 × 5.5 = 1523.5).
 */
export function roundEditCredits(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Total = exact detected duration in seconds × the selected editing rate. */
export function videoEditingCost(
  quality: EditQuality,
  seconds: number,
  rates?: Partial<Record<EditQuality, number>>,
): number {
  const duration = Math.max(1, Math.round(seconds));
  return roundEditCredits(videoEditingRate(quality, rates) * duration);
}

/** "4:37" — how a duration is shown to the user. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return "0 MB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes > 100 * 1024 * 1024 ? 0 : 1)} MB`;
}
