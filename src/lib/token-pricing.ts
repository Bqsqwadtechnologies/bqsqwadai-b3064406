/**
 * Token accounting — client-safe types only.
 *
 * Every rate is created by an administrator at runtime and stored in Firestore
 * (`tokenPricingRules/{id}`). There are intentionally no default rates and no
 * fallback prices here: when no rule matches an operation the backend refuses
 * to guess a charge rather than invent one.
 *
 * Admin UI presents prices as credits per individual token. Legacy persisted
 * fields remain credits-per-1k for Worker compatibility (see cross-platform
 * sync contract).
 */

export type TokenRule = import("./provider-rate-defaults").PerTokenRates & {
  id: string;
  /** Model id the rule applies to, or "*" for every model of the provider. */
  model: string;
  provider: string;
  /** Credits charged per 1,000 input tokens (legacy storage unit). */
  inputCreditsPer1k: number;
  /** Credits charged per 1,000 cached input tokens (legacy storage unit). */
  cachedInputCreditsPer1k?: number;
  /** Credits charged per 1,000 output tokens (legacy storage unit). */
  outputCreditsPer1k: number;
  /** Private provider USD rates; never altered by percentage policy saves. */
  inputUsdPerMillion?: number;
  outputUsdPerMillion?: number;
  cachedInputUsdPerMillion?: number;
  inputImageUsdPerMillion?: number;
  outputImageUsdPerMillion?: number;
  /** Minimum credits charged for a single operation. */
  minimumCredits: number;
  /** Read-time warning only; true when stored customer credit rates are incomplete. */
  priceConfigurationError?: boolean;
  status: "active" | "inactive";
  effectiveFrom: string;
  /** Empty array = all plans. */
  plans: string[];
  /** Empty array = all features. */
  features: string[];
  /** Bumped on every save so stored usage records stay explainable. */
  version: number;
  updatedAt: string;
};

/** Cost of one non-token generation (image, video, voice, transcription…). */
export type GenerationRule = {
  id: string;
  /** Operation id, e.g. "image.generate", "video.render", "speech.transcribe". */
  operation: string;
  label: string;
  credits: number;
  /** Optional per-unit rate, e.g. credits per second of video or audio. */
  creditsPerUnit: number;
  unit: "none" | "second" | "minute" | "page" | "image";
  status: "active" | "inactive";
  version: number;
  updatedAt: string;
};

export type ChargeBreakdown = {
  credits: number;
  ruleId: string;
  ruleVersion: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
  provider: string;
};
