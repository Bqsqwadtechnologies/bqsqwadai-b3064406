import { adminAtomicDocuments, adminGetDoc } from "@/lib/firebase-admin.server";
import {
  calculateQuotaApplication,
  getQuotaMonthKey,
  MONTHLY_FREE_QUOTAS,
  TURN_TOKEN_CAPS,
  type QuotaFeature,
  type QuotaStatus,
  type UserMonthlyQuotaDoc,
} from "./monthly-quota";

export function getQuotaDocPath(uid: string, date: Date = new Date()): string {
  const monthKey = getQuotaMonthKey(date);
  return `userMonthlyQuotas/${uid}_${monthKey}`;
}

export async function getUserMonthlyQuota(
  uid: string,
  date: Date = new Date(),
): Promise<UserMonthlyQuotaDoc | null> {
  if (!uid || uid === "GUEST") return null;
  const path = getQuotaDocPath(uid, date);
  const doc = await adminGetDoc(path);
  if (!doc) return null;
  return doc as unknown as UserMonthlyQuotaDoc;
}

export async function getQuotaStatusForUser(
  uid: string,
  feature: QuotaFeature,
  date: Date = new Date(),
): Promise<QuotaStatus> {
  const month = getQuotaMonthKey(date);
  if (feature === "companion") {
    return {
      feature: "companion",
      month,
      hasFreeQuota: false,
      freeInputRemaining: 0,
      freeOutputRemaining: 0,
      freeInputLimit: 0,
      freeOutputLimit: 0,
      turnCap: {
        maxInputTokens: TURN_TOKEN_CAPS.companion.maxInputTokens,
        maxOutputTokens: TURN_TOKEN_CAPS.companion.maxOutputTokens,
      },
      isUsingFreeQuota: false,
    };
  }

  const spec = MONTHLY_FREE_QUOTAS[feature];
  if (!uid || uid === "GUEST") {
    return {
      feature,
      month,
      hasFreeQuota: true,
      freeInputRemaining: spec.freeInputTokens,
      freeOutputRemaining: spec.freeOutputTokens,
      freeInputLimit: spec.freeInputTokens,
      freeOutputLimit: spec.freeOutputTokens,
      isUsingFreeQuota: true,
    };
  }

  const quotaDoc = await getUserMonthlyQuota(uid, date);
  const usage = quotaDoc?.[feature];
  const usedFreeInput = Number(usage?.freeInputTokensUsed ?? 0);
  const usedFreeOutput = Number(usage?.freeOutputTokensUsed ?? 0);

  const freeInputRemaining = Math.max(0, spec.freeInputTokens - usedFreeInput);
  const freeOutputRemaining = Math.max(0, spec.freeOutputTokens - usedFreeOutput);
  const hasFreeQuota = freeInputRemaining > 0 || freeOutputRemaining > 0;

  return {
    feature,
    month,
    hasFreeQuota,
    freeInputRemaining,
    freeOutputRemaining,
    freeInputLimit: spec.freeInputTokens,
    freeOutputLimit: spec.freeOutputTokens,
    isUsingFreeQuota: hasFreeQuota,
  };
}

export async function hasRemainingFreeMonthlyQuota(
  uid: string,
  feature: "lifematters" | "learning",
  date: Date = new Date(),
): Promise<boolean> {
  const status = await getQuotaStatusForUser(uid, feature, date);
  return status.hasFreeQuota;
}

export async function applyMonthlyQuotaUsage(params: {
  uid: string;
  feature: "lifematters" | "learning";
  inputTokens: number;
  outputTokens: number;
  date?: Date;
}): Promise<{
  freeInputTokens: number;
  freeOutputTokens: number;
  billableInputTokens: number;
  billableOutputTokens: number;
  isFreeQuotaActive: boolean;
  remainingFreeInputAfter: number;
  remainingFreeOutputAfter: number;
}> {
  const { uid, feature, inputTokens, outputTokens } = params;
  const date = params.date ?? new Date();
  const monthKey = getQuotaMonthKey(date);
  const path = getQuotaDocPath(uid, date);

  // Read-modify-write inside a Firestore compare-and-set commit so two
  // concurrent turns can never both spend the same free allowance.
  const calc = await adminAtomicDocuments([path], (docs) => {
    const existing = docs[path] as UserMonthlyQuotaDoc | null;
    const currentUsage = existing?.[feature];
    const currentFreeInputUsed = Number(currentUsage?.freeInputTokensUsed ?? 0);
    const currentFreeOutputUsed = Number(currentUsage?.freeOutputTokensUsed ?? 0);
    const totalInputUsed = Number(currentUsage?.usedInputTokens ?? 0);
    const totalOutputUsed = Number(currentUsage?.usedOutputTokens ?? 0);
    const result = calculateQuotaApplication({
      feature,
      inputTokens,
      outputTokens,
      currentFreeInputUsed,
      currentFreeOutputUsed,
    });
    const now = new Date().toISOString();
    return {
      patches: {
        [path]: {
          uid,
          month: monthKey,
          updatedAt: now,
          [feature]: {
            usedInputTokens: totalInputUsed + inputTokens,
            usedOutputTokens: totalOutputUsed + outputTokens,
            freeInputTokensUsed: result.newFreeInputUsed,
            freeOutputTokensUsed: result.newFreeOutputUsed,
            updatedAt: now,
          },
        },
      },
      result,
    };
  });

  return {
    freeInputTokens: calc.freeInputTokens,
    freeOutputTokens: calc.freeOutputTokens,
    billableInputTokens: calc.billableInputTokens,
    billableOutputTokens: calc.billableOutputTokens,
    isFreeQuotaActive: calc.isFreeQuotaActive,
    remainingFreeInputAfter: calc.remainingFreeInputAfter,
    remainingFreeOutputAfter: calc.remainingFreeOutputAfter,
  };
}

export async function recordCompanionTurnUsage(params: {
  uid: string;
  inputTokens: number;
  outputTokens: number;
  date?: Date;
}): Promise<void> {
  const { uid, inputTokens, outputTokens } = params;
  const date = params.date ?? new Date();
  const monthKey = getQuotaMonthKey(date);
  const path = getQuotaDocPath(uid, date);

  await adminAtomicDocuments([path], (docs) => {
    const existing = docs[path] as UserMonthlyQuotaDoc | null;
    const compUsage = existing?.companion;
    const now = new Date().toISOString();
    return {
      patches: {
        [path]: {
          uid,
          month: monthKey,
          updatedAt: now,
          companion: {
            usedInputTokens: Number(compUsage?.usedInputTokens ?? 0) + inputTokens,
            usedOutputTokens: Number(compUsage?.usedOutputTokens ?? 0) + outputTokens,
            turnsCount: Number(compUsage?.turnsCount ?? 0) + 1,
            updatedAt: now,
          },
        },
      },
      result: undefined,
    };
  });
}
