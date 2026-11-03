import { z } from "zod";
import type { AdminPermission } from "./admin-roles";

export const supportId = z.string().trim().min(1).max(128).refine((value) => !value.includes("/") && !value.includes("\\\\") && !value.includes("?") && !value.includes("#"), "Invalid account ID.");
export const supportActionSchema = z.object({
  idToken: z.string().min(20), uid: supportId,
  action: z.enum(["note", "reply", "suspend", "reactivate", "grant", "remove"]),
  reason: z.string().trim().min(4).max(500),
  requestId: z.string().uuid(), confirmed: z.literal(true),
  credits: z.number().int().min(1).max(1_000_000).optional(),
}).superRefine((v, ctx) => {
  if ((v.action === "grant" || v.action === "remove") && v.credits === undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Credit amount required", path: ["credits"] });
});
export type SupportAction = z.infer<typeof supportActionSchema>;
export function supportPermission(action: SupportAction["action"]): AdminPermission {
  if (action === "grant" || action === "remove") return "support.credits";
  if (action === "suspend" || action === "reactivate") return "users.manage";
  return "support.tickets";
}

/** Allow-listed scalar fields only: no raw documents, tokens or nested configuration. */
export type SupportValue = string | number | boolean | null;

export function supportFields<const T extends readonly string[]>(
  row: Record<string, unknown> | null,
  keys: T,
): { [K in T[number]]?: SupportValue } {
  const out: Record<string, SupportValue> = {};
  if (!row) return out as { [K in T[number]]?: SupportValue };
  for (const key of keys) {
    const v = row[key];
    if (v === null || typeof v === "number" || typeof v === "boolean") out[key] = v;
    else if (typeof v === "string") out[key] = sanitizeSupportText(v);
  }
  return out as { [K in T[number]]?: SupportValue };
}
export function sanitizeSupportText(value: string): string {
  return value.slice(0, 2000)
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/\b(?:sk-|AIza)[A-Za-z0-9_-]{12,}/g, "[REDACTED]")
    .replace(/((?:password|secret|token|api[_ -]?key|pin|otp)\s*[:=]\s*)\S+/gi, "$1[REDACTED]");
}
export const issueSchema = z.object({
  subject: z.string().trim().min(4).max(120),
  description: z.string().trim().min(8).max(2000),
  category: z.enum(["account", "billing", "connector", "catalog", "app", "other"]),
  correlationCode: z.string().trim().regex(/^[A-Za-z0-9_-]{0,100}$/).default(""),
  requestId: z.string().uuid(),
});

/** Concrete shapes the support console renders; optional means "not exposed to this role". */
export type SupportProfile = {
  uid?: SupportValue;
  userId?: SupportValue;
  customerId?: SupportValue;
  accountId?: SupportValue;
  email?: SupportValue;
  fullName?: SupportValue;
  accountStatus?: SupportValue;
  subscriptionPlan?: SupportValue;
  suspended?: SupportValue;
  credits?: SupportValue;
  subCredits?: SupportValue;
  subExpiresAt?: SupportValue;
  createdAt?: SupportValue;
  lastLogin?: SupportValue;
  lastSeen?: SupportValue;
  onlineStatus?: SupportValue;
  emailVerified?: SupportValue;
};
export type SupportSearchRow = SupportProfile & { uid: string };
export type SupportLedgerRow = { id: string; type?: SupportValue; feature?: SupportValue; credits?: SupportValue; balanceAfter?: SupportValue; reason?: SupportValue; createdAt?: SupportValue };
export type SupportPurchaseRow = { id: string; provider?: SupportValue; planId?: SupportValue; status?: SupportValue; fulfilledAt?: SupportValue; amount?: SupportValue; currency?: SupportValue; createdAt?: SupportValue };
export type SupportPlayEntitlement = { source?: SupportValue; planId?: SupportValue; productId?: SupportValue; basePlanId?: SupportValue; state?: SupportValue; endDate?: SupportValue; autoRenewEnabled?: SupportValue };
export type SupportIssueRow = { id: string; refCode?: SupportValue; subject?: SupportValue; description?: SupportValue; category?: SupportValue; status?: SupportValue; assignedTo?: SupportValue; createdAt?: SupportValue };
export type SupportNoteRow = { id: string; reason?: SupportValue; actorUid?: SupportValue; createdAt?: SupportValue };
export type SupportReplyRow = { id: string; message?: SupportValue; actorUid?: SupportValue; actorEmail?: SupportValue; createdAt?: SupportValue; read?: SupportValue };
export type SupportAuditRow = { id: string; action?: SupportValue; summary?: SupportValue; actorEmail?: SupportValue; before?: SupportValue; after?: SupportValue; createdAt?: SupportValue };
export type SupportAccountView = {
  profile: SupportProfile;
  ledger: SupportLedgerRow[];
  purchases: SupportPurchaseRow[];
  play: SupportPlayEntitlement;
  issues: SupportIssueRow[];
  notes: SupportNoteRow[];
  replies: SupportReplyRow[];
  history: SupportAuditRow[];
  deviceCount: number | null;
  unavailable: string[];
  billingAvailable: boolean;
  connectorStatus: string;
  sessionStatus: string;
};