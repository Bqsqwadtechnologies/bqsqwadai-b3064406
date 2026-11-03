/**
 * Token accounting — client-safe types only.
 *
 * Every rate is created by an administrator at runtime and stored in Firestore
 * (`tokenPricingRules/{id}`). There are intentionally no default rates and no
 * fallback prices here: when no rule matches an operation the backend refuses
 * to guess a charge rather than invent one.
 *
 * Admin UI, canonical storage and settlement use credits per individual token.
 * Optional per-1k fields are read-only compatibility mirrors for older Worker versions.
 */

export type TokenRule = import("./provider-rate-defaults").PerTokenRates & {
  id: string;
  /** Model id the rule applies to, or "*" for every model of the provider. */
  model: string;
  provider: string;
  /** Customer classification; all keeps legacy rules compatible. */
  customerClass?: "all" | "free" | "paid";
  /** Canonical customer price in credits per ONE input token. */
  inputCreditsPerToken?: number;
  /** Legacy storage unit, retained for backwards compatibility. */
  inputCreditsPer1k?: number;
  /** Canonical customer price in credits per ONE cached input token. */
  cachedInputCreditsPerToken?: number;
  /** Legacy storage unit, retained for backwards compatibility. */
  cachedInputCreditsPer1k?: number;
  /** Canonical customer price in credits per ONE output token. */
  outputCreditsPerToken?: number;
  /** Legacy storage unit, retained for backwards compatibility. */
  outputCreditsPer1k?: number;
  /** Private provider USD rates; never altered by percentage policy saves. */
  inputUsdPerMillion?: number;
  outputUsdPerMillion?: number;
  cachedInputUsdPerMillion?: number;
  inputImageUsdPerMillion?: number;
  outputImageUsdPerMillion?: number;
  /** Customer credits per modality token, independent of text token rates. */
  inputAudioCreditsPerToken?: number;
  outputAudioCreditsPerToken?: number;
  inputImageCreditsPerToken?: number;
  outputImageCreditsPerToken?: number;
  inputAudioUsdPerMillion?: number;
  outputAudioUsdPerMillion?: number;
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
  /** Exact provider model ID, or * for a shared legacy/default rule. */
  model?: string;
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


/** Customer credit rates are normalized to one token; legacy per-1k docs remain readable. */
export type TokenCreditRateSource = {
  inputCreditsPerToken?: unknown;
  inputCreditsPer1k?: unknown;
  cachedInputCreditsPerToken?: unknown;
  cachedInputCreditsPer1k?: unknown;
  outputCreditsPerToken?: unknown;
  outputCreditsPer1k?: unknown;
};

export function creditsPerToken(rule: TokenCreditRateSource): number {
  if (typeof rule.inputCreditsPerToken === "number") return rule.inputCreditsPerToken;
  return typeof rule.inputCreditsPer1k === "number" ? rule.inputCreditsPer1k / 1000 : Number.NaN;
}

export function cachedInputCreditsPerToken(rule: TokenCreditRateSource): number {
  if (typeof rule.cachedInputCreditsPerToken === "number") return rule.cachedInputCreditsPerToken;
  return typeof rule.cachedInputCreditsPer1k === "number" ? rule.cachedInputCreditsPer1k / 1000 : Number.NaN;
}

export function outputCreditsPerToken(rule: TokenCreditRateSource): number {
  if (typeof rule.outputCreditsPerToken === "number") return rule.outputCreditsPerToken;
  return typeof rule.outputCreditsPer1k === "number" ? rule.outputCreditsPer1k / 1000 : Number.NaN;
}
