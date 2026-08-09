/**
 * Centralised BQ Sqwad AI video-model registry (client-safe).
 *
 * This is the SINGLE source of truth for customer-facing video pricing.
 * The frontend, backend, credit engine and Admin Dashboard all read these
 * shapes; live overrides are stored in Firestore at `config/videoModels`
 * (see `video-catalog.server.ts`). Never hardcode a video price anywhere else.
 */

export type VideoProviderId = "kyma" | "veo" | "kling";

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
    displayName: "Kling 2.5 Pro",
    provider: "kyma",
    providerModel: "kling-2.5-pro",
    active: true,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [5, 10, 15, 20],
    providerDurations: [5, 10],
    resolution: "1080p",
    audio: false,
    imageToVideo: true,
    entitlement: null,
  },
  // Future models — inactive until an administrator explicitly activates them.
  {
    id: "bq-video-kling-3-pro",
    displayName: "Kling 3 Pro",
    provider: "kyma",
    providerModel: "kling-3-pro",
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
    id: "bq-video-kling-3-pro-audio",
    displayName: "Kling 3 Pro (audio)",
    provider: "kyma",
    providerModel: "kling-3-pro-audio",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [5, 10],
    providerDurations: [5, 10],
    resolution: "1080p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-veo-3-fast",
    displayName: "Veo 3 Fast",
    provider: "kyma",
    providerModel: "veo-3-fast",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [8],
    providerDurations: [8],
    resolution: "720p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-veo-3",
    displayName: "Veo 3",
    provider: "kyma",
    providerModel: "veo-3",
    active: false,
    creditPerSecond: 13,
    costType: "per_second",
    durations: [8],
    providerDurations: [8],
    resolution: "1080p",
    audio: true,
    imageToVideo: true,
    entitlement: null,
  },
  {
    id: "bq-video-seedance-2-fast",
    displayName: "Seedance 2 Fast",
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
    displayName: "Seedance 2 Pro",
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
    displayName: "Hailuo 02 512P",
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
    displayName: "Hailuo 02 768P",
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
    displayName: "Hailuo 02 1080P",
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
];

/** Hard safety ceiling regardless of admin configuration. */
export const MAX_VIDEO_SECONDS = 60;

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
    displayName: model.displayName,
    creditPerSecond: model.creditPerSecond,
    durations: [...model.durations].sort((a, b) => a - b),
    resolution: model.resolution,
    audio: model.audio,
    imageToVideo: model.imageToVideo,
    entitlement: model.entitlement,
  };
}
