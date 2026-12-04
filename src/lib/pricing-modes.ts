/**
 * Consumer pricing modes shared by the website, the Cloudflare Worker and
 * Android. Mirrors cloudflare-worker/src/consumer-pricing-native.js in the
 * Android repository; both read the administrator document
 * `pricingModeMultipliers/config`, so a change in Admin applies everywhere
 * without a release.
 *
 * Standard mode is always exactly 1×. Every advanced mode (deep, advanced,
 * exam, research, simulation, analysis) defaults to 3× the measured token cost
 * and is editable by administrators (1–100×). The browser never sends a price
 * or a multiplier: the server selects the mode from validated request fields.
 */

export const PRICING_MODE_CONFIG_PATH = "pricingModeMultipliers/config";

export const PRICING_MODES = [
  "standard",
  "deep",
  "advanced",
  "exam",
  "research",
  "simulation",
  "analysis",
] as const;
export type PricingMode = (typeof PRICING_MODES)[number];

export const DEFAULT_ADVANCED_MODE_MULTIPLIER = 3;
export const MIN_MODE_MULTIPLIER = 1;
export const MAX_MODE_MULTIPLIER = 100;

export const CONSUMER_FEATURE_MODES: Record<string, PricingMode[]> = {
  chat: ["standard", "deep", "research", "advanced"],
  companion: ["standard"],
  truth_guard: ["standard", "deep"],
  learning_studio: ["standard", "exam", "advanced"],
  life_matters: ["standard", "deep"],
  frontier_lab: ["standard", "research", "simulation", "advanced"],
  data_analysis: ["standard", "advanced", "analysis"],
  deep_research: ["research"],
};

export const CONSUMER_FEATURE_LABELS: Record<string, string> = {
  chat: "Main chat",
  companion: "AI Companion",
  truth_guard: "TruthGuard AI",
  learning_studio: "Learning Studio",
  life_matters: "Life Mathis",
  frontier_lab: "Frontier Lab",
  data_analysis: "Data analysis",
  deep_research: "Deep research",
};

export const PRICING_MODE_LABELS: Record<PricingMode, string> = {
  standard: "Standard",
  deep: "Deep",
  advanced: "Advanced",
  exam: "Exam",
  research: "Research",
  simulation: "Simulation",
  analysis: "Analysis",
};

const FEATURE_ALIASES: Record<string, string[]> = {
  chat: ["chat", "text-chat", "main_chat"],
  companion: ["companion", "companion_chat", "companion_checkin"],
  truth_guard: ["truth_guard", "truthguard", "truthguard_check"],
  learning_studio: ["learning_studio", "learning", "learning_tokens", "learn"],
  life_matters: ["life_matters", "lifematters", "life_mathis", "lifemathis"],
  frontier_lab: ["frontier_lab", "frontier", "frontierlab"],
  data_analysis: ["data_analysis", "data_analyst", "data_analysis_workspace"],
  deep_research: ["deep_research", "web.research"],
};

export function canonicalConsumerFeature(feature: unknown): string {
  const key = String(feature ?? "")
    .trim()
    .toLowerCase();
  for (const [canonical, aliases] of Object.entries(FEATURE_ALIASES)) {
    if (aliases.includes(key)) return canonical;
  }
  return key;
}

export type ModeMultiplierConfig = {
  defaults?: Partial<Record<PricingMode, number>>;
  features?: Record<string, Partial<Record<PricingMode, number>>>;
  version?: number;
  updatedAt?: string;
  updatedBy?: string;
};

const isValidMultiplier = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= MIN_MODE_MULTIPLIER &&
  value <= MAX_MODE_MULTIPLIER;

/** Clamp a requested mode to the feature's allowlist; anything unknown is standard. */
export function allowedPricingMode(feature: unknown, mode: unknown): PricingMode {
  const canonical = canonicalConsumerFeature(feature);
  const requested = String(mode ?? "")
    .trim()
    .toLowerCase() as PricingMode;
  const allowed = CONSUMER_FEATURE_MODES[canonical] ?? ["standard"];
  return allowed.includes(requested) ? requested : "standard";
}

/** Effective multiplier: feature override, then mode default, then built-in 3×. */
export function resolveModeMultiplier(
  config: ModeMultiplierConfig | null | undefined,
  feature: unknown,
  mode: unknown,
): {
  multiplier: number;
  mode: PricingMode;
  source: "standard" | "feature" | "default" | "builtin";
  version: number;
} {
  const pricingMode = allowedPricingMode(feature, mode);
  const version = Number(config?.version || 0);
  if (pricingMode === "standard")
    return { multiplier: 1, mode: pricingMode, source: "standard", version };
  const canonical = canonicalConsumerFeature(feature);
  const featureValue = config?.features?.[canonical]?.[pricingMode];
  if (isValidMultiplier(featureValue))
    return { multiplier: featureValue, mode: pricingMode, source: "feature", version };
  const defaultValue = config?.defaults?.[pricingMode];
  if (isValidMultiplier(defaultValue))
    return { multiplier: defaultValue, mode: pricingMode, source: "default", version };
  return {
    multiplier: DEFAULT_ADVANCED_MODE_MULTIPLIER,
    mode: pricingMode,
    source: "builtin",
    version: 0,
  };
}

/** Apply a multiplier to measured credits without float noise. */
export function applyModeMultiplier(credits: number, multiplier: number): number {
  const raw = Math.max(0, Number(credits) || 0) * (isValidMultiplier(multiplier) ? multiplier : 1);
  return raw > 0 ? Number(raw.toPrecision(15)) : 0;
}

/** Validate an administrator update. Empty feature values fall back to the mode default. */
export function sanitizeModeMultiplierConfig(
  input: ModeMultiplierConfig,
  previous: ModeMultiplierConfig | null | undefined,
): Required<Pick<ModeMultiplierConfig, "defaults" | "features" | "version">> {
  const out = {
    defaults: {} as Partial<Record<PricingMode, number>>,
    features: {} as Record<string, Partial<Record<PricingMode, number>>>,
    version: Number(previous?.version || 0) + 1,
  };
  for (const mode of PRICING_MODES) {
    if (mode === "standard") continue;
    const value = input?.defaults?.[mode] ?? previous?.defaults?.[mode];
    if (value === undefined || value === null) continue;
    if (!isValidMultiplier(Number(value)))
      throw new Error(`The ${PRICING_MODE_LABELS[mode]} multiplier must be between 1 and 100.`);
    out.defaults[mode] = Number(value);
  }
  for (const [feature, modes] of Object.entries(CONSUMER_FEATURE_MODES)) {
    for (const mode of modes) {
      if (mode === "standard") continue;
      const value = input?.features?.[feature]?.[mode];
      if (value === undefined || value === null || (value as unknown) === "") continue;
      if (!isValidMultiplier(Number(value))) {
        throw new Error(
          `${CONSUMER_FEATURE_LABELS[feature] ?? feature} ${PRICING_MODE_LABELS[mode]} multiplier must be between 1 and 100.`,
        );
      }
      (out.features[feature] ??= {})[mode] = Number(value);
    }
  }
  return out;
}
