export type QuotaFeature = "lifematters" | "learning" | "companion";

export interface MonthlyQuotaSpec {
  name: string;
  freeInputTokens: number;
  freeOutputTokens: number;
}

export const MONTHLY_FREE_QUOTAS: Record<"lifematters" | "learning", MonthlyQuotaSpec> = {
  lifematters: {
    name: "Life Mathis",
    freeInputTokens: 500,
    freeOutputTokens: 600,
  },
  learning: {
    name: "Learning Studio",
    freeInputTokens: 1000,
    freeOutputTokens: 1500,
  },
} as const;

export const TURN_TOKEN_CAPS = {
  companion: {
    name: "AI Companion",
    maxInputTokens: 2000,
    maxOutputTokens: 1000,
  },
} as const;

export interface FeatureQuotaUsage {
  usedInputTokens: number;
  usedOutputTokens: number;
  freeInputTokensUsed: number;
  freeOutputTokensUsed: number;
  updatedAt: string;
}

export interface UserMonthlyQuotaDoc {
  uid: string;
  month: string; // YYYY_MM
  lifematters?: FeatureQuotaUsage;
  learning?: FeatureQuotaUsage;
  companion?: {
    usedInputTokens: number;
    usedOutputTokens: number;
    turnsCount: number;
    updatedAt: string;
  };
  updatedAt: string;
}

export interface QuotaStatus {
  feature: QuotaFeature;
  month: string;
  hasFreeQuota: boolean;
  freeInputRemaining: number;
  freeOutputRemaining: number;
  freeInputLimit: number;
  freeOutputLimit: number;
  turnCap?: {
    maxInputTokens: number;
    maxOutputTokens: number;
  };
  isUsingFreeQuota: boolean;
}

export function getQuotaMonthKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}_${m}`;
}

export function calculateQuotaApplication(params: {
  feature: "lifematters" | "learning";
  inputTokens: number;
  outputTokens: number;
  currentFreeInputUsed: number;
  currentFreeOutputUsed: number;
}) {
  const spec = MONTHLY_FREE_QUOTAS[params.feature];
  const remainingFreeInput = Math.max(0, spec.freeInputTokens - params.currentFreeInputUsed);
  const remainingFreeOutput = Math.max(0, spec.freeOutputTokens - params.currentFreeOutputUsed);

  const freeInput = Math.min(params.inputTokens, remainingFreeInput);
  const freeOutput = Math.min(params.outputTokens, remainingFreeOutput);

  const billableInput = Math.max(0, params.inputTokens - freeInput);
  const billableOutput = Math.max(0, params.outputTokens - freeOutput);

  return {
    freeInputTokens: freeInput,
    freeOutputTokens: freeOutput,
    billableInputTokens: billableInput,
    billableOutputTokens: billableOutput,
    isFreeQuotaActive: freeInput > 0 || freeOutput > 0 || (remainingFreeInput > 0 || remainingFreeOutput > 0),
    newFreeInputUsed: params.currentFreeInputUsed + freeInput,
    newFreeOutputUsed: params.currentFreeOutputUsed + freeOutput,
    remainingFreeInputAfter: Math.max(0, remainingFreeInput - freeInput),
    remainingFreeOutputAfter: Math.max(0, remainingFreeOutput - freeOutput),
  };
}
