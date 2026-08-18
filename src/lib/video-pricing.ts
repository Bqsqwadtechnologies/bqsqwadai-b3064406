/**
 * Authoritative BQ Sqwad AI video-generation pricing and duration limits.
 *
 * This module is client-safe and is the SINGLE source of truth for:
 *   • the credit rate of every video quality tier;
 *   • the durations a customer may select;
 *   • the maximum duration the render backend can actually deliver.
 *
 * The Video Studio UI and the server-side generation handler both read these
 * values, so the price shown can never differ from the price charged.
 */

export type VideoQualityTier = "standard" | "hd" | "2k" | "4k";

export const VIDEO_QUALITY_TIER_IDS: VideoQualityTier[] = ["standard", "hd", "2k", "4k"];

/** Credits charged for every second of generated video, per quality tier. */
export const VIDEO_QUALITY_RATES: Record<VideoQualityTier, number> = {
  standard: 7,
  hd: 10,
  "2k": 13,
  "4k": 16,
};

export const VIDEO_QUALITY_TIER_LABEL: Record<VideoQualityTier, string> = {
  standard: "Standard",
  hd: "1080p / Enhanced",
  "2k": "2K",
  "4k": "4K Ultra HD",
};

export const VIDEO_QUALITY_TIER_NOTE: Record<VideoQualityTier, string> = {
  standard: "Everyday quality, fastest render",
  hd: "Sharper detail and cleaner motion",
  "2k": "High detail for large screens",
  "4k": "Maximum detail and clarity",
};

/**
 * Maximum length the render backend can actually deliver today. The duration
 * selector never advertises anything beyond this value.
 */
export const VIDEO_MAX_GENERATION_SECONDS = 60;

/** Every duration BQ may offer, in seconds — filtered by the backend maximum. */
const ALL_DURATION_CHOICES = [
  5, 10, 20, 30, 40, 60, 300, 600, 1_200, 1_800, 2_400, 3_600,
];

/** Durations the customer may select right now (always ≤ the backend maximum). */
export function videoDurationOptions(
  maxSeconds: number = VIDEO_MAX_GENERATION_SECONDS,
): number[] {
  const options = ALL_DURATION_CHOICES.filter((value) => value <= maxSeconds);
  return options.length > 0 ? options : [Math.max(5, Math.round(maxSeconds))];
}

/** "20 seconds", "1 minute", "30 minutes" — minutes only when exact. */
export function formatVideoDuration(seconds: number): string {
  const value = Math.max(1, Math.round(seconds));
  if (value < 60) return `${value} seconds`;
  if (value % 60 === 0) {
    const minutes = value / 60;
    return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  }
  return `${value} seconds`;
}

/** Short label used on compact duration buttons. */
export function shortVideoDuration(seconds: number): string {
  const value = Math.max(1, Math.round(seconds));
  return value < 60 ? `${value}s` : value % 60 === 0 ? `${value / 60}m` : `${value}s`;
}

export function normaliseVideoQualityTier(value: unknown): VideoQualityTier {
  const key = String(value ?? "").toLowerCase();
  switch (key) {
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

/**
 * Live rate for a quality tier. `rates` is the administrator-controlled table
 * from the authoritative configuration; the constants above are only the
 * fallback used before the configuration has loaded.
 */
export function videoQualityRate(
  quality: VideoQualityTier,
  rates?: Partial<Record<VideoQualityTier, number>>,
): number {
  const live = rates?.[quality];
  if (typeof live === "number" && live > 0) return live;
  return VIDEO_QUALITY_RATES[quality] ?? VIDEO_QUALITY_RATES.hd;
}

/** Total = exact duration in seconds × the rate of the selected quality. */
export function videoGenerationCost(
  quality: VideoQualityTier,
  seconds: number,
  rates?: Partial<Record<VideoQualityTier, number>>,
): number {
  const duration = Math.max(1, Math.round(seconds));
  return Math.ceil(videoQualityRate(quality, rates) * duration);
}

/**
 * Server-side duration guard. Accepts only a duration BQ actually offers, so a
 * tampered browser request can never buy a length the backend cannot render.
 */
export function assertSelectableVideoDuration(
  seconds: number,
  maxSeconds: number = VIDEO_MAX_GENERATION_SECONDS,
): number {
  const duration = Math.round(Number(seconds));
  const options = videoDurationOptions(maxSeconds);
  if (!Number.isFinite(duration) || !options.includes(duration)) {
    throw new Error(
      `Choose one of the supported video lengths: ${options
        .map((value) => formatVideoDuration(value))
        .join(", ")}.`,
    );
  }
  return duration;
}

/** Everything the UI needs for a live cost preview. */
export function videoCostBreakdown(
  quality: VideoQualityTier,
  seconds: number,
  rates?: Partial<Record<VideoQualityTier, number>>,
) {
  const rate = videoQualityRate(quality, rates);
  const duration = Math.max(1, Math.round(seconds));
  return {
    quality,
    qualityLabel: VIDEO_QUALITY_TIER_LABEL[quality],
    seconds: duration,
    durationLabel: formatVideoDuration(duration),
    rate,
    total: videoGenerationCost(quality, duration, rates),
  };
}