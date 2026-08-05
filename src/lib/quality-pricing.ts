/**
 * Client-safe quality-based credit pricing.
 *
 * Higher output quality costs more credits because it needs more compute.
 * These are DEFAULTS — the live values live in Firestore at `config/pricing`
 * under `quality` and can be edited by the administrator.
 */

export type QualityLevel = "standard" | "hd" | "2k" | "4k";

export const QUALITY_LEVELS: QualityLevel[] = ["standard", "hd", "2k", "4k"];

export const QUALITY_LABEL: Record<QualityLevel, string> = {
  standard: "Standard",
  hd: "HD (1080p)",
  "2k": "2K",
  "4k": "4K Ultra HD",
};

export const QUALITY_SHORT: Record<QualityLevel, string> = {
  standard: "SD",
  hd: "HD",
  "2k": "2K",
  "4k": "4K",
};

export type PerSecondRates = Record<QualityLevel, number>;

export type QualityPricing = {
  /** Live Camera assistant, charged per second of active AI processing. */
  camera: PerSecondRates;
  /** AI video editing, charged per second of processed video. */
  videoEdit: PerSecondRates;
  /** AI video generation, charged per second of generated video. */
  videoGen: PerSecondRates;
  /** AI music / audio generation, charged per second of audio. */
  music: PerSecondRates;
  /** AI image editing operations, charged per completed operation. */
  imageEdit: Record<QualityLevel, number>;
};

export const DEFAULT_QUALITY_PRICING: QualityPricing = {
  camera: { standard: 0.4, hd: 0.6, "2k": 0.8, "4k": 1.0 },
  videoEdit: { standard: 0.5, hd: 0.7, "2k": 0.9, "4k": 1.1 },
  videoGen: { standard: 0.7, hd: 0.9, "2k": 1.1, "4k": 1.3 },
  music: { standard: 0.5, hd: 0.7, "2k": 0.9, "4k": 1.1 },
  imageEdit: { standard: 10, hd: 18, "2k": 30, "4k": 50 },
};

function rate(rates: PerSecondRates | undefined, quality: QualityLevel, fallback: PerSecondRates) {
  const value = rates?.[quality];
  return typeof value === "number" && value > 0 ? value : fallback[quality];
}

export function cameraRate(q: QualityPricing | undefined, quality: QualityLevel): number {
  return rate(q?.camera, quality, DEFAULT_QUALITY_PRICING.camera);
}

export function videoEditRate(q: QualityPricing | undefined, quality: QualityLevel): number {
  return rate(q?.videoEdit, quality, DEFAULT_QUALITY_PRICING.videoEdit);
}

export function videoGenRate(q: QualityPricing | undefined, quality: QualityLevel): number {
  return rate(q?.videoGen, quality, DEFAULT_QUALITY_PRICING.videoGen);
}

export function musicRate(q: QualityPricing | undefined, quality: QualityLevel): number {
  return rate(q?.music, quality, DEFAULT_QUALITY_PRICING.music);
}

export function imageEditCost(q: QualityPricing | undefined, quality: QualityLevel): number {
  const value = q?.imageEdit?.[quality];
  return typeof value === "number" && value > 0
    ? value
    : DEFAULT_QUALITY_PRICING.imageEdit[quality];
}

/** Cost of a timed job, rounded up to whole credits (never charge fractions). */
export function timedCost(perSecond: number, seconds: number): number {
  return Math.max(1, Math.ceil(perSecond * Math.max(1, Math.round(seconds))));
}

export function formatCredits(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, "");
}

/** Legacy camera quality keys map onto the four public quality levels. */
export function normaliseQuality(value: string | null | undefined): QualityLevel {
  switch ((value ?? "").toLowerCase()) {
    case "hd":
    case "1080p":
      return "hd";
    case "2k":
    case "qhd":
      return "2k";
    case "4k":
    case "ultra":
      return "4k";
    default:
      return "standard";
  }
}
