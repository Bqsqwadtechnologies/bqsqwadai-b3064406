/**
 * Centralised BQ Sqwad AI video-model registry (client-safe).
 *
 * This is the SINGLE source of truth for customer-facing video pricing.
 * The frontend, backend, credit engine and Admin Dashboard all read these
 * shapes; live overrides are stored in Firestore at `config/videoModels`
 * (see `video-catalog.server.ts`). Never hardcode a video price anywhere else.
 */

export type VideoProviderId = "heygen" | "kyma";

export type VideoModelConfig = {
  /** BQ-facing model id — the only id the browser ever sends. */
  id: string;
  displayName: string;
  provider: VideoProviderId;
  /** Provider-side model id. Never sent by, or shown to, the browser. */
  providerModel: string;
  active: boolean;
  /** Customer price in BQ credits for every second of generated video. */
  creditPerSecond: number;
  costType: "per_second";
  /** Durations the user may pick, in seconds. */
  durations: number[];
  /** Durations the provider renders natively (longer jobs are split). */
  providerDurations: number[];
  resolution: string;
  audio: boolean;
  imageToVideo: boolean;
  /** Entitlement capability required, or null when credits alone are enough. */
  entitlement: string | null;
};

/** 100 credits = $5.99 → the equivalent value of a single BQ credit. */
export const CREDIT_USD_VALUE = 5.99 / 100;

export const DEFAULT_VIDEO_MODELS: VideoModelConfig[] = [
  {
    id: "bq-video-standard",
    displayName: "BQ Video Standard",
    provider: "heygen",
    providerModel: "avatar-video-v3",
    active: true,
    creditPerSecond: 5,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [5, 10],
    resolution: "720p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-1080p",
    displayName: "BQ Video 1080P",
    provider: "heygen",
    providerModel: "avatar-video-v3-1080p",
    active: true,
    creditPerSecond: 7.5,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [5, 10],
    resolution: "1080p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-2k",
    displayName: "BQ Video 2K",
    provider: "heygen",
    providerModel: "avatar-video-v3-2k",
    active: true,
    creditPerSecond: 7.5,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [5, 10],
    resolution: "2K",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-4k",
    displayName: "BQ Video 4K",
    provider: "heygen",
    providerModel: "avatar-video-v3-4k",
    active: true,
    creditPerSecond: 10,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [8],
    resolution: "4K",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-veo-3",
    displayName: "BQ Video Cinematic",
    provider: "heygen",
    providerModel: "avatar-video-v3-cinematic",
    active: false,

    creditPerSecond: 13,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [8],
    resolution: "1080p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-kling-1",
    displayName: "BQ Video Cinematic (Ultra)",
    provider: "heygen",
    providerModel: "avatar-video-v3-ultra",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [5, 10],
    resolution: "1080p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },

  {
    id: "bq-video-seedance-2-fast",
    displayName: "BQ Video Swift",
    provider: "kyma",
    providerModel: "seedance-2-fast",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [5, 10],
    providerDurations: [5, 10],
    resolution: "720p",
    audio: false,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-seedance-2-pro",
    displayName: "BQ Video Swift Pro",
    provider: "kyma",
    providerModel: "seedance-2-pro",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [5, 10],
    providerDurations: [5, 10],
    resolution: "1080p",
    audio: false,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-hailuo-02-512p",
    displayName: "BQ Video Lite 512p",
    provider: "kyma",
    providerModel: "hailuo-02-512p",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [6, 10],
    providerDurations: [6, 10],
    resolution: "512p",
    audio: false,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-hailuo-02-768p",
    displayName: "BQ Video Lite 768p",
    provider: "kyma",
    providerModel: "hailuo-02-768p",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [6, 10],
    providerDurations: [6, 10],
    resolution: "768p",
    audio: false,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-hailuo-02-1080p",
    displayName: "BQ Video Lite 1080p",
    provider: "kyma",
    providerModel: "hailuo-02-1080p",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [6, 10],
    providerDurations: [6, 10],
    resolution: "1080p",
    audio: false,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-veo-3-lite",
    displayName: "BQ Video Cinematic Lite",
    provider: "heygen",
    providerModel: "avatar-video-v3-lite",
    active: false,
    creditPerSecond: 10,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [8],
    resolution: "1080p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-veo-3-pro",
    displayName: "BQ Video Cinematic Pro",
    provider: "heygen",
    providerModel: "avatar-video-v3-pro",
    active: false,
    creditPerSecond: 16,
    costType: "per_second",
    durations: [5, 10, 15, 20, 30, 45, 60],
    providerDurations: [8],
    resolution: "4K",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
];


/** Hard safety ceiling regardless of admin configuration. */
export const MAX_VIDEO_SECONDS = 60;

/**
 * Provider/model names must never reach the browser — not from this registry,
 * not from an admin override, not from a provider error message.
 */
const PROVIDER_WORDS =
  /\b(avatar|v3|kling|cling|clip\s*\d(\.\d)?(\s*pro)?|kwai|kuaishou|heygen|hey\s?gen|veo|seedance|hailuo|minimax|kyma|runway|pika|luma|sora|google|openai|gemini)\b[^,·|]*/gi;

export function scrubProviderNames(value: string, fallback = "BQ Video"): string {
  const cleaned = value
    .replace(PROVIDER_WORDS, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s·|,–-]+|[\s·|,–-]+$/g, "")
    .trim();
  return cleaned.length > 1 ? cleaned : fallback;
}

/** requiredCredits = durationInSeconds × creditPerSecond. */
export function perSecondCredits(creditPerSecond: number, seconds: number): number {
  return Math.max(1, Math.ceil(creditPerSecond * Math.max(1, Math.round(seconds))));
}

/** requiredCredits = durationInSeconds × creditPerSecond. */
export function videoCreditCost(model: VideoModelConfig, seconds: number): number {
  return perSecondCredits(model.creditPerSecond, seconds);
}

/** Equivalent USD value of a credit amount (display only, never charged). */
export function creditsToUsd(credits: number): number {
  return Number((credits * CREDIT_USD_VALUE).toFixed(2));
}

export function activeVideoModels(models: VideoModelConfig[]): VideoModelConfig[] {
  return models.filter((m) => m.active);
}

export function findVideoModel(
  models: VideoModelConfig[],
  id: string,
): VideoModelConfig | undefined {
  return models.find((m) => m.id === id);
}

/** Public shape sent to the browser — no provider internals. */
export type PublicVideoModel = {
  id: string;
  displayName: string;
  creditPerSecond: number;
  durations: number[];
  resolution: string;
  audio: boolean;
  imageToVideo: boolean;
  entitlement: string | null;
};

export function toPublicVideoModel(model: VideoModelConfig): PublicVideoModel {
  return {
    id: model.id,
    displayName: scrubProviderNames(model.displayName),
    creditPerSecond: model.creditPerSecond,
    durations: [...model.durations].sort((a, b) => a - b),
    resolution: model.resolution,
    audio: model.audio,
    imageToVideo: model.imageToVideo,
    entitlement: model.entitlement,
  };
}

/** Maximum characters BQ accepts in a video prompt (client + server). */
export const MAX_VIDEO_PROMPT_CHARS = 50_000;
