/**
 * Shared AI model catalog contract (Prompt G).
 *
 * Clients never see provider model IDs or prices. They receive a public
 * projection containing only display fields + lock state for the current user.
 * Admin writes the full document under aiModelCatalog/{modelKey}.
 */

export type ModelKind =
  | "chat"
  | "image"
  | "transcribe"
  | "realtime"
  | "speech"
  | "embedding"
  | "moderation"
  | "other";

export type ModelStatus = "active" | "inactive";

export type AiModelCatalogEntry = {
  modelKey: string;
  /** Exact provider model ID — admin-only visibility. */
  providerModelId: string;
  provider: string;
  displayName: string;
  icon: string;
  description: string;
  kind: ModelKind;
  status: ModelStatus;
  sortOrder: number;
  allowFreeCredit: boolean;
  requiresPurchasedCredits: boolean;
  userSelectable: boolean;
  fallbackFor: string[];
  plans: string[];
  tags: string[];
  /** Per-token credit prices (admin-configured). Zero only after explicit Free confirm. */
  pricing: {
    inputCreditsPerToken: string;
    cachedInputCreditsPerToken: string;
    outputCreditsPerToken: string;
  };
  version: number;
  updatedAt: string;
};

/** Public projection returned to clients. Never includes provider IDs or prices. */
export type PublicModelProjection = {
  modelKey: string;
  displayName: string;
  icon: string;
  description: string;
  sortOrder: number;
  locked: boolean;
  lockReason: "model_unavailable" | "purchased_credits_required" | "out_of_credits" | null;
};

/** Seed launch models as active; chat still enforces its separately configured token-price rule and plan entitlements. Admins may deactivate either model explicitly. */
export const SEED_MODELS: AiModelCatalogEntry[] = [
  {
    modelKey: "bq-7-star",
    providerModelId: "gpt-6-luna",
    provider: "openai",
    displayName: "BQ-7-Star",
    icon: "star-spark",
    description: "Fast everyday intelligence",
    kind: "chat",
    status: "active",
    sortOrder: 1,
    allowFreeCredit: true,
    requiresPurchasedCredits: false,
    userSelectable: true,
    fallbackFor: [],
    plans: [],
    tags: ["fast", "intelligence"],
    pricing: {
      inputCreditsPerToken: "0",
      cachedInputCreditsPerToken: "0",
      outputCreditsPerToken: "0",
    },
    version: 1,
    updatedAt: new Date().toISOString(),
  },
  {
    modelKey: "bq-codron",
    providerModelId: "gpt-5.6-luna",
    provider: "openai",
    displayName: "BQ-Codron",
    icon: "code-circuit",
    description: "Coding advice · Intelligence · Ultra fast",
    kind: "chat",
    status: "active",
    sortOrder: 2,
    allowFreeCredit: false,
    requiresPurchasedCredits: true,
    userSelectable: true,
    fallbackFor: [],
    plans: [],
    tags: ["coding", "intelligence", "fast"],
    pricing: {
      inputCreditsPerToken: "0",
      cachedInputCreditsPerToken: "0",
      outputCreditsPerToken: "0",
    },
    version: 1,
    updatedAt: new Date().toISOString(),
  },
];

export type CanUseModelResult =
  | { ok: true }
  | { ok: false; reason: "model_unavailable" | "purchased_credits_required" | "out_of_credits" };

/**
 * Shared eligibility rule (Worker + website server).
 * hasPurchasedCredits = paid credit balance or active paid plan, never only free credit.
 */
export function canUseModel(
  user: { balance: number; hasPurchasedCredits: boolean },
  model: Pick<
    AiModelCatalogEntry,
    "status" | "requiresPurchasedCredits" | "allowFreeCredit"
  >,
): CanUseModelResult {
  if (model.status !== "active") {
    return { ok: false, reason: "model_unavailable" };
  }
  if ((model.requiresPurchasedCredits || !model.allowFreeCredit) && !user.hasPurchasedCredits) {
    return { ok: false, reason: "purchased_credits_required" };
  }
  if (user.balance <= 0) {
    return { ok: false, reason: "out_of_credits" };
  }
  return { ok: true };
}

/** Fixed public names for the BQ launch models. */
const BQ_MODEL_BRANDING: Record<string, { displayName: string; description: string }> = {
  "bq-7-star": { displayName: "BQ-7-Star", description: "Fast everyday intelligence" },
  "bq-codron": {
    displayName: "BQ-Codron",
    description: "Coding advice · Intelligence · Ultra fast",
  },
};

const PROVIDER_MODEL_PATTERN =
  /\b(?:chat\s*gpt|gpt)[\s-]*\d+(?:\.\d+)?(?:[\s-]*(?:luna|terra|sol|mini|nano|pro|turbo))*\b/gi;
const PROVIDER_NAME_PATTERN = /\b(?:openai|anthropic|claude|gemini|google|lovable)\b/gi;

function stripProviderNames(text: string): string {
  return text
    .replace(/\s*[-·,]?\s*powered by\b.*$/gi, "")
    .replace(PROVIDER_MODEL_PATTERN, "")
    .replace(PROVIDER_NAME_PATTERN, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\(\s*([^()]*?)\s*\)/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-·,:]+|[\s\-·,:]+$/g, "")
    .trim();
}

/**
 * Final user-facing names. The two launch models are locked to their BQ
 * names; any other row is cleaned of outside provider names so nothing like
 * "ChatGPT 6 Luna" or "powered by GPT-6 Luna" ever reaches the browser.
 */
export function publicModelBranding(
  modelKey: string,
  displayName: string,
  description: string,
): { displayName: string; description: string } {
  const fixed = BQ_MODEL_BRANDING[modelKey];
  if (fixed) return fixed;
  return {
    displayName: stripProviderNames(displayName) || "BQ Model",
    description: stripProviderNames(description),
  };
}

/** Build the public projection for a signed-in user. */
export function toPublicProjection(
  models: AiModelCatalogEntry[],
  user: { balance: number; hasPurchasedCredits: boolean },
): PublicModelProjection[] {
  return models
    .filter((m) => m.userSelectable)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((m) => {
      const result = canUseModel(user, m);
      const brand = publicModelBranding(m.modelKey, m.displayName, m.description);
      return {
        modelKey: m.modelKey,
        displayName: brand.displayName,
        icon: m.icon,
        description: brand.description,
        sortOrder: m.sortOrder,
        locked: !result.ok,
        lockReason: result.ok ? null : result.reason,
      };
    });
}
