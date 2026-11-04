/** Private defaults exposed only by administrator pricing handlers. USD per token. */
export const OPENAI_TOKEN_DEFAULTS = {
  inputUsdPerToken: 0.00000005,
  outputUsdPerToken: 0.00000025,
  cachedInputUsdPerToken: 0.000000005,
  audioInputUsdPerToken: 0.000032,
  audioOutputUsdPerToken: 0.000064,
  inputImageUsdPerToken: 0.000004,
  outputImageUsdPerToken: 0.000015,
  imageTextInputUsdPerToken: 0.0000025,
} as const;

/** Exact OpenAI text-model provider prices, USD per 1M tokens. */
export const OPENAI_MODEL_TOKEN_DEFAULTS_PER_MILLION = {
  "gpt-6-luna": {
    inputUsdPerMillion: 0.1,
    cachedInputUsdPerMillion: 0.01,
    outputUsdPerMillion: 0.5,
  },
  "gpt-5.6-luna": {
    inputUsdPerMillion: 0.2,
    cachedInputUsdPerMillion: 0.02,
    outputUsdPerMillion: 1.2,
  },
} as const;

/** GPT Image 2.5 Sunburst provider rates in USD per individual token.
 * Standard rates: text input $5/M, cached text input $1.25/M,
 * image input $8/M, and image output $30/M.
 */
const OPENAI_IMAGE_MODEL_TOKEN_DEFAULTS = {
  "gpt-image-2.5-sunburst": {
    inputUsdPerToken: 0.000005,
    cachedInputUsdPerToken: 0.00000125,
    inputImageUsdPerToken: 0.000008,
    outputImageUsdPerToken: 0.00003,
  },
} as const;

/** Model-specific provider rates in USD per individual token. */
export function openAiTokenRatesForModel(modelId: string): PerTokenRates | undefined {
  const normalized = String(modelId || "").trim().toLowerCase();
  const imageRates = OPENAI_IMAGE_MODEL_TOKEN_DEFAULTS[normalized as keyof typeof OPENAI_IMAGE_MODEL_TOKEN_DEFAULTS];
  if (imageRates) return { ...imageRates };
  const rates = OPENAI_MODEL_TOKEN_DEFAULTS_PER_MILLION[normalized as keyof typeof OPENAI_MODEL_TOKEN_DEFAULTS_PER_MILLION];
  if (!rates) return undefined;
  return {
    inputUsdPerToken: rates.inputUsdPerMillion / 1_000_000,
    cachedInputUsdPerToken: rates.cachedInputUsdPerMillion / 1_000_000,
    outputUsdPerToken: rates.outputUsdPerMillion / 1_000_000,
  };
}

export const CONNECTION_DEFAULTS = {
  liveVoiceUsdPerMinute: 0.05,
  liveCameraUsdPerMinute: 0.05,
  transcriptionUsdPerMinute: 0.003,
};
export type ConnectionRates = typeof CONNECTION_DEFAULTS;
export type PerTokenRates = { [K in keyof typeof OPENAI_TOKEN_DEFAULTS]?: number };

/** Legacy stored per-million fields are converted explicitly, never misread. */
export function tokenRates(rule: PerTokenRates & Record<string, unknown>): PerTokenRates {
  const legacy: Record<string, string> = {
    inputUsdPerToken: "inputUsdPerMillion", outputUsdPerToken: "outputUsdPerMillion",
    cachedInputUsdPerToken: "cachedInputUsdPerMillion", inputImageUsdPerToken: "inputImageUsdPerMillion",
    outputImageUsdPerToken: "outputImageUsdPerMillion",
  };
  return Object.fromEntries(Object.keys(OPENAI_TOKEN_DEFAULTS).map((key) => {
    const direct = rule[key];
    const old = rule[legacy[key]];
    return [key, typeof direct === "number" ? direct : typeof old === "number" ? old / 1_000_000 : undefined];
  }));
}

/** Text totals include cache/audio/image tokens on SDK text responses. */
export function providerTokenCost(rates: PerTokenRates, usage: {
  inputTokens: number; outputTokens: number; cachedInputTokens?: number;
  inputImageTokens?: number; outputImageTokens?: number;
  audioInputTokens?: number; audioOutputTokens?: number; imageTextInput?: boolean;
}): number {
  for (const value of Object.values(usage)) if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) throw new Error("Invalid provider usage report.");
  const cached = usage.cachedInputTokens ?? 0;
  const audioIn = usage.audioInputTokens ?? 0;
  const audioOut = usage.audioOutputTokens ?? 0;
  if (cached + audioIn > usage.inputTokens || audioOut > usage.outputTokens) throw new Error("Provider token details exceed totals.");
  const cost = (count: number, rate: number | undefined) => {
    if (count === 0) return 0;
    if (rate === undefined || !Number.isFinite(rate) || rate < 0) throw new Error("Provider usage rate is not configured for this token type.");
    return count * rate;
  };
  return cost(usage.inputTokens - cached - audioIn, usage.imageTextInput ? rates.imageTextInputUsdPerToken : rates.inputUsdPerToken)
    + cost(cached, rates.cachedInputUsdPerToken)
    + cost(usage.outputTokens - audioOut, rates.outputUsdPerToken)
    + cost(audioIn, rates.audioInputUsdPerToken) + cost(audioOut, rates.audioOutputUsdPerToken)
    + cost(usage.inputImageTokens ?? 0, rates.inputImageUsdPerToken)
    + cost(usage.outputImageTokens ?? 0, rates.outputImageUsdPerToken);
}

export function durationCost(seconds: number, usdPerMinute: number): number {
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(usdPerMinute) || usdPerMinute < 0) throw new Error("Invalid duration pricing.");
  return seconds / 60 * usdPerMinute;
}