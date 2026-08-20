/**
 * BQ Sqwad AI — HeyGen video catalogue (client-safe).
 *
 * Nothing in this file talks to HeyGen; it only describes what the provider
 * genuinely supports so the UI and the server agree on one truth:
 *
 *  - BQ quality tiers and their credit-per-second rates (admin editable).
 *  - Which HeyGen render engine backs each BQ video type.
 *  - Which resolutions/aspect ratios each engine actually accepts.
 *
 * Verified against HeyGen's `POST /v3/videos` and `POST /v3/video-agents`
 * schemas: resolutions are `720p | 1080p | 4k` and aspect ratios are
 * `16:9 | 9:16 | 4:5 | 5:4 | 1:1 | auto`. HeyGen exposes no arbitrary
 * width/height and no 1440p tier, so "2K" and "Custom" are mapped honestly
 * rather than silently faked.
 */

/* -------------------------------------------------------------------------- */
/* Quality tiers                                                              */
/* -------------------------------------------------------------------------- */

export type HeygenQuality = "standard" | "1080p" | "2k" | "4k";

export const HEYGEN_QUALITIES: HeygenQuality[] = ["standard", "1080p", "2k", "4k"];

export const HEYGEN_QUALITY_LABEL: Record<HeygenQuality, string> = {
  standard: "STANDARD",
  "1080p": "1080P",
  "2k": "2K",
  "4k": "4K",
};

export const HEYGEN_QUALITY_NOTE: Record<HeygenQuality, string> = {
  standard: "720p — fast, lowest cost",
  "1080p": "Full HD — the everyday choice",
  "2k": "Requested at the highest tier below 4K",
  "4k": "Ultra HD — sharpest output",
};

/** BQ default credit-per-second rates (administrator editable). */
export const DEFAULT_HEYGEN_RATES: Record<HeygenQuality, number> = {
  standard: 5,
  "1080p": 7.5,
  "2k": 7.5,
  "4k": 10,
};

/** HeyGen resolution each BQ tier maps to. `null` = no native equivalent. */
export const HEYGEN_RESOLUTION: Record<HeygenQuality, "720p" | "1080p" | "4k" | null> = {
  standard: "720p",
  "1080p": "1080p",
  "2k": null,
  "4k": "4k",
};

/* -------------------------------------------------------------------------- */
/* Aspect ratios                                                              */
/* -------------------------------------------------------------------------- */

export type HeygenAspect = "16:9" | "9:16" | "1:1" | "4:5" | "5:4" | "auto";

export const HEYGEN_ASPECT_LABEL: Record<HeygenAspect, string> = {
  "16:9": "Landscape · 16:9",
  "9:16": "Portrait · 9:16",
  "1:1": "Square · 1:1",
  "4:5": "Custom · 4:5 portrait",
  "5:4": "Custom · 5:4 landscape",
  auto: "Custom · match source",
};

/* -------------------------------------------------------------------------- */
/* Video types                                                                */
/* -------------------------------------------------------------------------- */

export type HeygenVideoTypeId =
  | "avatar-iii"
  | "avatar-iv"
  | "avatar-v"
  | "multi-scene"
  | "cinematic"
  | "video-agent";

export type HeygenMode = "script" | "scenes" | "prompt" | "agent";

export type HeygenVideoType = {
  id: HeygenVideoTypeId;
  label: string;
  blurb: string;
  /** How the render is driven: a spoken script, a scene prompt, or the agent. */
  mode: HeygenMode;
  /** HeyGen render engine, when the request takes one. */
  engine: "avatar_iii" | "avatar_iv" | "avatar_v" | null;
  /** BQ tiers the provider can actually deliver for this type. */
  qualities: HeygenQuality[];
  aspects: HeygenAspect[];
  needsAvatar: boolean;
  needsVoice: boolean;
  /** Hard ceiling on billable seconds for one render. */
  maxSeconds: number;
  /** Prompt/script character ceiling. */
  maxInput: number;
  active: boolean;
  /** Product entitlement required, or `null` for every signed-in account. */
  entitlement: string | null;
  /** What BQ pays HeyGen per finished minute, when published. */
  providerUsdPerMinute: number | null;
  /** 4K minute price when the provider charges a premium for it. */
  providerUsdPerMinute4k: number | null;
  /** Shown in the UI whenever a requested option cannot be honoured natively. */
  limitation: string | null;
};

export const DEFAULT_HEYGEN_TYPES: HeygenVideoType[] = [
  {
    id: "avatar-iii",
    label: "Presenter video",
    blurb:
      "Your script, spoken by a studio presenter with natural lip-sync. Best for clear talking-head videos.",
    mode: "script",
    engine: "avatar_iii",
    qualities: ["standard", "1080p", "2k", "4k"],
    aspects: ["16:9", "9:16", "1:1", "4:5", "5:4", "auto"],
    needsAvatar: true,
    needsVoice: true,
    maxSeconds: 300,
    maxInput: 4000,
    active: true,
    entitlement: null,
    providerUsdPerMinute: 1,
    providerUsdPerMinute4k: 1.2,
    limitation: null,
  },
  {
    id: "avatar-iv",
    label: "Expressive presenter",
    blurb:
      "The widest choice of presenters with expressive motion — best when you want natural gestures.",
    mode: "script",
    engine: "avatar_iv",
    qualities: ["standard", "1080p", "2k", "4k"],
    aspects: ["16:9", "9:16", "1:1", "4:5", "5:4", "auto"],
    needsAvatar: true,
    needsVoice: true,
    maxSeconds: 300,
    maxInput: 4000,
    active: true,
    entitlement: null,
    providerUsdPerMinute: 1,
    providerUsdPerMinute4k: 1.2,
    limitation: null,
  },
  {
    id: "avatar-v",
    label: "Premium presenter",
    blurb:
      "Highest-fidelity presenter rendering. Available on selected presenters only.",
    mode: "script",
    engine: "avatar_v",
    qualities: ["standard", "1080p", "2k", "4k"],
    aspects: ["16:9", "9:16", "1:1", "4:5", "5:4", "auto"],
    needsAvatar: true,
    needsVoice: true,
    maxSeconds: 300,
    maxInput: 4000,
    active: true,
    entitlement: null,
    providerUsdPerMinute: null,
    providerUsdPerMinute4k: null,
    limitation: null,
  },
  {
    id: "cinematic",
    label: "Cinematic scene",
    blurb:
      "Prompt-driven cinematic shot guided by up to three presenter looks. No script — motion and speech come from your prompt.",
    mode: "prompt",
    engine: null,
    qualities: ["standard", "1080p"],
    aspects: ["16:9", "9:16", "1:1"],
    needsAvatar: true,
    needsVoice: false,
    maxSeconds: 15,
    maxInput: 4000,
    active: true,
    entitlement: null,
    providerUsdPerMinute: null,
    providerUsdPerMinute4k: null,
    limitation: "Cinematic videos top out at 1080p and 15 seconds.",
  },
  {
    id: "multi-scene",
    label: "Multi-scene story",
    blurb:
      "Build one video from several scenes — each scene gets its own script, presenter and voice, and they are assembled into a single finished video.",
    mode: "scenes",
    engine: "avatar_iii",
    qualities: ["standard", "1080p", "2k", "4k"],
    aspects: ["16:9", "9:16", "1:1", "4:5", "5:4", "auto"],
    needsAvatar: true,
    needsVoice: true,
    maxSeconds: 300,
    maxInput: 8000,
    active: true,
    entitlement: null,
    providerUsdPerMinute: 1,
    providerUsdPerMinute4k: 1.2,
  limitation: null,
  },
  {
    id: "video-agent",
    label: "BQ AI Agent video",
    blurb:
      "Describe the video you want and the BQ AI Agent writes the script, picks the presenter, composes the scenes and creates it.",
    mode: "agent",
    engine: null,
    qualities: ["standard"],
    aspects: ["16:9", "9:16"],
    needsAvatar: false,
    needsVoice: false,
    maxSeconds: 300,
    maxInput: 8000,
    active: true,
    entitlement: null,
    providerUsdPerMinute: null,
    providerUsdPerMinute4k: null,
    limitation:
      "The agent chooses its own output resolution, so it always bills at the STANDARD rate.",
  },
];

/** Up to this many scenes in one multi-scene video. */
export const HEYGEN_MAX_SCENES = 8;

/* -------------------------------------------------------------------------- */
/* Pricing helpers — one implementation, shared by the UI and the backend      */
/* -------------------------------------------------------------------------- */

export type HeygenRates = Record<HeygenQuality, number>;

/** Credits for a render: rate × billable seconds, rounded up, minimum 1s. */
export function heygenCreditCost(rate: number, seconds: number): number {
  const billable = Math.max(1, Math.ceil(Number(seconds) || 0));
  return Math.max(1, Math.ceil(rate * billable));
}

/** Rough spoken length of a script (~150 words per minute). */
export function estimateScriptSeconds(script: string): number {
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(3, Math.ceil(words / 2.5));
}

/**
 * Words that fit a target spoken duration. Measured against finished renders:
 * a 25-word script came back as 8.96s, i.e. ~2.8 spoken words per second.
 */
export function wordsForSeconds(seconds: number): number {
  return Math.max(8, Math.min(900, Math.round(Math.max(3, seconds) * 2.8)));
}

/** What BQ pays HeyGen for a finished render, when the rate is known. */
export function heygenProviderCostUsd(
  type: Pick<HeygenVideoType, "providerUsdPerMinute" | "providerUsdPerMinute4k">,
  quality: HeygenQuality,
  seconds: number,
): number | null {
  const perMinute = quality === "4k" ? (type.providerUsdPerMinute4k ?? type.providerUsdPerMinute) : type.providerUsdPerMinute;
  if (perMinute === null || perMinute === undefined) return null;
  const minutes = Math.max(1 / 60, seconds / 60);
  return Number((perMinute * minutes).toFixed(4));
}

/** Highest tier this type can natively deliver at or below the request. */
export function resolveHeygenQuality(
  type: HeygenVideoType,
  requested: HeygenQuality,
): { quality: HeygenQuality; resolution: "720p" | "1080p" | "4k"; downgraded: boolean } {
  const order = HEYGEN_QUALITIES;
  const wanted = order.indexOf(requested);
  for (let i = wanted; i >= 0; i -= 1) {
    const tier = order[i]!;
    const resolution = HEYGEN_RESOLUTION[tier];
    if (resolution && type.qualities.includes(tier)) {
      return { quality: tier, resolution, downgraded: i !== wanted };
    }
  }
  return { quality: "standard", resolution: "720p", downgraded: requested !== "standard" };
}
