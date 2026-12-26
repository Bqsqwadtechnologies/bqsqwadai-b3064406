/**
 * Business Enterprise (Custom) pricing model — client-safe.
 *
 * This module defines the ONLY prices used for the enterprise plan builder.
 * The client uses it to render a live quote as the buyer changes options; the
 * server (business.functions.ts / business.server.ts) imports these exact
 * same functions to RECOMPUTE the authoritative total from the submitted
 * configuration before any checkout is started — the client-sent price is
 * never trusted.
 */

export type BillingCycle = "monthly" | "yearly";

/** Feature toggles offered on the custom Enterprise plan. */
export type EnterpriseFeatureKey =
  | "voiceAI"
  | "liveCamera"
  | "videoGeneration"
  | "videoEditing"
  | "aiStudio"
  | "musicGeneration"
  | "apiAccess"
  | "prioritySupport"
  | "dedicatedManager"
  | "whiteLabel"
  | "customTraining"
  | "customIntegrations"
  | "extraStorage"
  | "extraCredits";

export const ENTERPRISE_FEATURE_KEYS: EnterpriseFeatureKey[] = [
  "voiceAI",
  "liveCamera",
  "videoGeneration",
  "videoEditing",
  "aiStudio",
  "musicGeneration",
  "apiAccess",
  "prioritySupport",
  "dedicatedManager",
  "whiteLabel",
  "customTraining",
  "customIntegrations",
  "extraStorage",
  "extraCredits",
];

export const ENTERPRISE_FEATURE_LABEL: Record<EnterpriseFeatureKey, string> = {
  voiceAI: "Voice AI",
  liveCamera: "AI Live Camera",
  videoGeneration: "AI Video Generation",
  videoEditing: "AI Video Editing",
  aiStudio: "AI Studio",
  musicGeneration: "Music Generation",
  apiAccess: "API Access",
  prioritySupport: "Priority Support",
  dedicatedManager: "Dedicated Account Manager",
  whiteLabel: "White-label Branding",
  customTraining: "Custom AI Training",
  customIntegrations: "Custom Integrations",
  extraStorage: "Extra Storage Block (+500 GB)",
  extraCredits: "Extra AI Credits Block (+100,000 msgs)",
};

/** USD per month for each toggle. */
export const ENTERPRISE_FEATURE_PRICE: Record<EnterpriseFeatureKey, number> = {
  voiceAI: 39.99,
  liveCamera: 49.99,
  videoGeneration: 79.99,
  videoEditing: 59.99,
  aiStudio: 69.99,
  musicGeneration: 34.99,
  apiAccess: 34.99,
  prioritySupport: 34.99,
  dedicatedManager: 139.99,
  whiteLabel: 199.0,
  customTraining: 249.99,
  customIntegrations: 149.99,
  extraStorage: 19.99,
  extraCredits: 29.99,
};

export type EnterpriseFeatureFlags = Record<EnterpriseFeatureKey, boolean>;

/** Features not offered right now (continuation 7.3). Hidden in the builder and always off on the server. */
export const ENTERPRISE_UNAVAILABLE_FEATURES: ReadonlySet<EnterpriseFeatureKey> = new Set<EnterpriseFeatureKey>([
  "videoGeneration",
  "videoEditing",
]);

/** Feature toggles shown to buyers. */
export const ENTERPRISE_OFFERED_FEATURE_KEYS: EnterpriseFeatureKey[] = ENTERPRISE_FEATURE_KEYS.filter(
  (key) => !ENTERPRISE_UNAVAILABLE_FEATURES.has(key),
);

export const ENTERPRISE_DEFAULT_FEATURES: EnterpriseFeatureFlags = ENTERPRISE_FEATURE_KEYS.reduce(
  (acc, key) => ({ ...acc, [key]: false }),
  {} as EnterpriseFeatureFlags,
);

export type EnterpriseConfig = {
  assistants: number;
  teamMembers: number;
  /** AI messages per month. */
  messages: number;
  storageGb: number;
  features: EnterpriseFeatureFlags;
};

export const ENTERPRISE_LIMITS = {
  assistants: { min: 1, max: 5000, step: 1 },
  teamMembers: { min: 1, max: 5000, step: 1 },
  messages: { min: 10_000, max: 10_000_000, step: 10_000 },
  storageGb: { min: 10, max: 100_000, step: 10 },
};

/** Enterprise base platform fee, per month. */
export const ENTERPRISE_BASE_MONTHLY = 499.99;

/** Unit prices, per month. */
export const ENTERPRISE_UNIT_PRICE = {
  perAssistant: 14.99,
  perTeamMember: 5.99,
  perThousandMessages: 0.6,
  perGbStorage: 0.35,
};

/** What is bundled free in the base fee before per-unit charges apply. */
export const ENTERPRISE_BUNDLED = {
  assistants: 10,
  teamMembers: 25,
  messages: 100_000,
  storageGb: 200,
};

export const ENTERPRISE_YEARLY_DISCOUNT_PERCENT = 20;

export const ENTERPRISE_DEFAULT_CONFIG: EnterpriseConfig = {
  assistants: ENTERPRISE_BUNDLED.assistants,
  teamMembers: ENTERPRISE_BUNDLED.teamMembers,
  messages: ENTERPRISE_BUNDLED.messages,
  storageGb: ENTERPRISE_BUNDLED.storageGb,
  features: ENTERPRISE_DEFAULT_FEATURES,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Normalises and bounds a client-submitted configuration. Never trust it raw. */
export function clampEnterpriseConfig(input: unknown): EnterpriseConfig {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<EnterpriseConfig>;
  const rawFeatures = (raw.features && typeof raw.features === "object" ? raw.features : {}) as Partial<
    Record<string, unknown>
  >;
  const features = ENTERPRISE_FEATURE_KEYS.reduce((acc, key) => {
    acc[key] = rawFeatures[key] === true && !ENTERPRISE_UNAVAILABLE_FEATURES.has(key);
    return acc;
  }, {} as EnterpriseFeatureFlags);

  return {
    assistants: clampNumber(
      raw.assistants,
      ENTERPRISE_LIMITS.assistants.min,
      ENTERPRISE_LIMITS.assistants.max,
      ENTERPRISE_DEFAULT_CONFIG.assistants,
    ),
    teamMembers: clampNumber(
      raw.teamMembers,
      ENTERPRISE_LIMITS.teamMembers.min,
      ENTERPRISE_LIMITS.teamMembers.max,
      ENTERPRISE_DEFAULT_CONFIG.teamMembers,
    ),
    messages: clampNumber(
      raw.messages,
      ENTERPRISE_LIMITS.messages.min,
      ENTERPRISE_LIMITS.messages.max,
      ENTERPRISE_DEFAULT_CONFIG.messages,
    ),
    storageGb: clampNumber(
      raw.storageGb,
      ENTERPRISE_LIMITS.storageGb.min,
      ENTERPRISE_LIMITS.storageGb.max,
      ENTERPRISE_DEFAULT_CONFIG.storageGb,
    ),
    features,
  };
}

export type EnterpriseLineItem = { label: string; monthly: number };

export type EnterpriseQuote = {
  lineItems: EnterpriseLineItem[];
  /** Sum of all line items, monthly, before the annual discount. */
  subtotalMonthly: number;
  cycle: BillingCycle;
  yearlyDiscountPercent: number;
  /** What the buyer pays for the chosen cycle (per year for "yearly"). */
  total: number;
  /** Amount saved per year by choosing annual billing, vs. 12x monthly. */
  yearlySavings: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * The single authoritative pricing function. Both the client preview and the
 * server checkout call this exact function on the exact same config — the
 * server result is what is actually charged.
 */
export function computeEnterpriseQuote(config: EnterpriseConfig, cycle: BillingCycle): EnterpriseQuote {
  const lineItems: EnterpriseLineItem[] = [
    { label: "Enterprise base platform", monthly: ENTERPRISE_BASE_MONTHLY },
  ];

  const extraAssistants = Math.max(0, config.assistants - ENTERPRISE_BUNDLED.assistants);
  if (extraAssistants > 0) {
    lineItems.push({
      label: `AI assistants (+${extraAssistants} beyond ${ENTERPRISE_BUNDLED.assistants} bundled)`,
      monthly: round2(extraAssistants * ENTERPRISE_UNIT_PRICE.perAssistant),
    });
  }

  const extraTeam = Math.max(0, config.teamMembers - ENTERPRISE_BUNDLED.teamMembers);
  if (extraTeam > 0) {
    lineItems.push({
      label: `Team members (+${extraTeam} beyond ${ENTERPRISE_BUNDLED.teamMembers} bundled)`,
      monthly: round2(extraTeam * ENTERPRISE_UNIT_PRICE.perTeamMember),
    });
  }

  const extraMessages = Math.max(0, config.messages - ENTERPRISE_BUNDLED.messages);
  if (extraMessages > 0) {
    lineItems.push({
      label: `AI messages (+${extraMessages.toLocaleString("en-US")}/mo beyond ${ENTERPRISE_BUNDLED.messages.toLocaleString("en-US")} bundled)`,
      monthly: round2((extraMessages / 1000) * ENTERPRISE_UNIT_PRICE.perThousandMessages),
    });
  }

  const extraStorageGb = Math.max(0, config.storageGb - ENTERPRISE_BUNDLED.storageGb);
  if (extraStorageGb > 0) {
    lineItems.push({
      label: `Storage (+${extraStorageGb} GB beyond ${ENTERPRISE_BUNDLED.storageGb} GB bundled)`,
      monthly: round2(extraStorageGb * ENTERPRISE_UNIT_PRICE.perGbStorage),
    });
  }

  for (const key of ENTERPRISE_FEATURE_KEYS) {
    if (config.features[key]) {
      lineItems.push({ label: ENTERPRISE_FEATURE_LABEL[key], monthly: ENTERPRISE_FEATURE_PRICE[key] });
    }
  }

  const subtotalMonthly = round2(lineItems.reduce((sum, item) => sum + item.monthly, 0));
  const fullYear = round2(subtotalMonthly * 12);
  const yearlyTotal = round2(fullYear * (1 - ENTERPRISE_YEARLY_DISCOUNT_PERCENT / 100));
  const yearlySavings = round2(fullYear - yearlyTotal);

  return {
    lineItems,
    subtotalMonthly,
    cycle,
    yearlyDiscountPercent: ENTERPRISE_YEARLY_DISCOUNT_PERCENT,
    total: cycle === "yearly" ? yearlyTotal : subtotalMonthly,
    yearlySavings,
  };
}
