/**
 * BQ Sqwad AI — administrator-controlled GENERATION pricing (credit costs).
 *
 * This module is client-safe and defines the SHAPE and the DEFAULTS of every
 * credit rate an administrator may change at runtime. The live values are
 * stored in the authoritative configuration document (`config/pricing` →
 * `generation`, and `config/animation` for the cartoon rate) and are read by:
 *
 *   • the Admin Control Center (edit)
 *   • the public pricing surfaces (display)
 *   • the Studio cost calculators (estimate)
 *   • the server-side generation handlers (the real charge)
 *
 * Nothing else may hold a second copy of these numbers.
 *
 * IMPORTANT: these are CREDIT COSTS (what a generation consumes), never money.
 * Money prices live in `pricing.ts` (`subscriptions`) — the two must never be
 * confused or edited through the same control.
 */
import {
  VIDEO_QUALITY_RATES,
  VIDEO_MAX_GENERATION_SECONDS,
  type VideoQualityTier,
} from "@/lib/video-pricing";
import {
  VIDEO_EDIT_RATES,
  VIDEO_EDIT_MAX_SECONDS,
  type EditQuality,
} from "@/lib/video-edit-pricing";
import { ANIMATION_CREDITS_PER_SECOND } from "@/lib/animation-catalog";
import {
  DEFAULT_QUALITY_PRICING,
  type PerSecondRates,
  type QualityLevel,
} from "@/lib/quality-pricing";

export type VideoGenerationPricing = {
  /** Credits per second of generated video, per quality tier. */
  rates: Record<VideoQualityTier, number>;
  /** Longest render the backend may accept. */
  maxSeconds: number;
};

export type VideoEditPricing = {
  /** Credits per second of the source video, per output quality. */
  rates: Record<EditQuality, number>;
  maxSeconds: number;
};

export type AnimationPricing = {
  /** Cartoon credits per generated second (official BQ rate: 20). */
  creditsPerSecond: number;
  maxSeconds: number;
};

export type GenerationPricing = {
  /** Normal Video Creator (text/image/script → video). */
  video: VideoGenerationPricing;
  /** Normal video editing. */
  videoEdit: VideoEditPricing;
  /** Cartoon / Animation Studio — deliberately independent of `video`. */
  animation: AnimationPricing;
  /** AI image generation / editing, charged per completed operation. */
  image: Record<QualityLevel, number>;
  /** AI music / audio generation, per second. */
  music: PerSecondRates;
  /** Live Camera AI, per second of processing. */
  camera: PerSecondRates;
};

export const DEFAULT_GENERATION_PRICING: GenerationPricing = {
  video: { rates: { ...VIDEO_QUALITY_RATES }, maxSeconds: VIDEO_MAX_GENERATION_SECONDS },
  videoEdit: { rates: { ...VIDEO_EDIT_RATES }, maxSeconds: VIDEO_EDIT_MAX_SECONDS },
  animation: { creditsPerSecond: ANIMATION_CREDITS_PER_SECOND, maxSeconds: 120 },
  image: { ...DEFAULT_QUALITY_PRICING.imageEdit },
  music: { ...DEFAULT_QUALITY_PRICING.music },
  camera: { ...DEFAULT_QUALITY_PRICING.camera },
};

const nonNegative = (value: unknown, fallback: number, max = 100_000): number => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback;
};

const wholePositive = (value: unknown, fallback: number, max = 100_000): number => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};

function mergeRates<K extends string>(
  stored: unknown,
  defaults: Record<K, number>,
): Record<K, number> {
  const source = (stored ?? {}) as Record<string, unknown>;
  const out = {} as Record<K, number>;
  for (const key of Object.keys(defaults) as K[]) {
    out[key] = nonNegative(source[key], defaults[key]);
  }
  return out;
}

/**
 * Merges a stored (possibly partial or hand-edited) configuration document over
 * the defaults. A missing, malformed or non-positive value always falls back to
 * the shipped default, so a bad document can never make generation free.
 */
export function normaliseGenerationPricing(stored: unknown): GenerationPricing {
  const raw = (stored ?? {}) as Partial<Record<keyof GenerationPricing, unknown>>;
  const video = (raw.video ?? {}) as Record<string, unknown>;
  const videoEdit = (raw.videoEdit ?? {}) as Record<string, unknown>;
  const animation = (raw.animation ?? {}) as Record<string, unknown>;
  const d = DEFAULT_GENERATION_PRICING;
  return {
    video: {
      rates: mergeRates(video.rates, d.video.rates),
      maxSeconds: wholePositive(video.maxSeconds, d.video.maxSeconds, 3_600),
    },
    videoEdit: {
      rates: mergeRates(videoEdit.rates, d.videoEdit.rates),
      maxSeconds: wholePositive(videoEdit.maxSeconds, d.videoEdit.maxSeconds, 3_600),
    },
    animation: {
      creditsPerSecond: nonNegative(animation.creditsPerSecond, d.animation.creditsPerSecond, 10_000),
      maxSeconds: wholePositive(animation.maxSeconds, d.animation.maxSeconds, 3_600),
    },
    image: mergeRates(raw.image, d.image),
    music: mergeRates(raw.music, d.music),
    camera: mergeRates(raw.camera, d.camera),
  };
}
