/**
 * Prompt K — Conversation vault (server-only). Clients forbidden.
 */
import { randomUUID } from "node:crypto";
import { adminGetDoc, adminSetDoc, adminUpdateAtomic, type VerifiedUser } from "@/lib/firebase-admin.server";

export function redactForVault(text: string): string {
  let t = String(text || "");
  t = t.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[card]");
  t = t.replace(/\b\d{11}\b/g, "[id]");
  if (/\b(otp|bvn|nin|pin)\b/i.test(t)) t = t.replace(/\b\d{3,8}\b/g, "[redacted]");
  return t;
}

export function businessIngressAllowed(
  entitlement: { state?: string; status?: string; expiresAt?: string | null } | null,
  now = Date.now(),
): { allowed: boolean; reason?: string } {
  if (!entitlement) return { allowed: false, reason: "no_entitlement" };
  const state = String(entitlement.state || entitlement.status || "");
  if (!["active", "trialing", "grace"].includes(state)) return { allowed: false, reason: "inactive" };
  if (entitlement.expiresAt) {
    const expiry = Date.parse(entitlement.expiresAt);
    if (!Number.isFinite(expiry) || expiry <= now) return { allowed: false, reason: "expired" };
  }
  return { allowed: true };
}

const nonNegativeFinite = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};

export function storageMeterView(
  storage: { planQuotaBytes?: number; addOnBytes?: number; usedBytes?: number; addonOfferThresholdPct?: number },
  planActive: boolean,
) {
  const total = nonNegativeFinite(storage.planQuotaBytes) + nonNegativeFinite(storage.addOnBytes);
  const used = nonNegativeFinite(storage.usedBytes);
  const percent = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  const requestedThreshold = Number(storage.addonOfferThresholdPct ?? 90);
  const threshold = Number.isFinite(requestedThreshold)
    ? Math.min(100, Math.max(1, requestedThreshold))
    : 90;
  return {
    usedBytes: used,
    totalBytes: total,
    percent,
    showAddonOffer: planActive && total > 0 && percent >= threshold,
    showRenewalOnly: !planActive,
  };
}

export async function getBusinessStorage(businessId: string) {
  const doc = await adminGetDoc(`businessStorage/${businessId}`);
  return {
    planQuotaBytes: nonNegativeFinite(doc?.planQuotaBytes),
    addOnBytes: nonNegativeFinite(doc?.addOnBytes),
    usedBytes: nonNegativeFinite(doc?.usedBytes),
    addonOfferThresholdPct: nonNegativeFinite(doc?.addonOfferThresholdPct ?? 90) || 90,
    updatedAt: typeof doc?.updatedAt === "string" ? doc.updatedAt : null,
  };
}

export type VaultExportReason = "court_order" | "legal_request" | "data_subject";

export function canApproveVaultExport(
  request: { status?: string; requesterUid?: string; expiresAt?: string },
  approverUid: string,
  now = Date.now(),
): { allowed: boolean; reason?: string } {
  if (request.status !== "pending_approval") return { allowed: false, reason: "not_pending" };
  if (!request.requesterUid || !approverUid || request.requesterUid === approverUid) {
    return { allowed: false, reason: "second_admin_required" };
  }
  const expiry = request.expiresAt ? Date.parse(request.expiresAt) : NaN;
  if (!Number.isFinite(expiry) || expiry <= now) return { allowed: false, reason: "expired" };
  return { allowed: true };
}

/** Two-person vault export request. Both participants must be distinct admins. */
export async function requestVaultExport(input: {
  requester: VerifiedUser;
  businessId: string;
  threadId?: string;
  reasonType: VaultExportReason;
  referenceNumber: string;
}) {
  if (!input.requester.isAdmin) throw new Error("Admin only.");
  const businessId = input.businessId.trim();
  const referenceNumber = input.referenceNumber.trim();
  if (!businessId || businessId.length > 160) throw new Error("A valid business is required.");
  if (!referenceNumber || referenceNumber.length > 120) throw new Error("A valid legal or case reference is required.");
  if (input.threadId && input.threadId.length > 160) throw new Error("Invalid thread reference.");

  const id = `export_${randomUUID()}`;
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000).toISOString();
  await adminSetDoc(`vaultExports/${id}`, {
    id,
    requesterUid: input.requester.uid,
    businessId,
    threadId: input.threadId ?? null,
    reasonType: input.reasonType,
    referenceNumber,
    status: "pending_approval",
    approverUid: null,
    createdAt: createdAt.toISOString(),
    expiresAt,
  }, false);
  return { id, status: "pending_approval" as const, expiresAt };
}

/** Approval is bound to the stored request; caller cannot choose the requester UID. */
export async function approveVaultExport(input: {
  actor: VerifiedUser;
  exportId: string;
}) {
  if (!input.actor.isAdmin) throw new Error("Admin only.");
  if (!/^export_[a-f0-9-]{36}$/i.test(input.exportId)) throw new Error("Invalid export request.");
  const approvedAt = new Date().toISOString();
  const approval = await adminUpdateAtomic(`vaultExports/${input.exportId}`, (request) => {
    if (!request) throw new Error("Export request not found.");
    const decision = canApproveVaultExport(request, input.actor.uid);
    if (!decision.allowed) {
      if (decision.reason === "second_admin_required") {
        throw new Error("A second admin must approve; the requester cannot approve their own export.");
      }
      if (decision.reason === "expired") throw new Error("Export approval window has expired. Submit a new request.");
      throw new Error("This export request is no longer pending approval.");
    }
    return {
      patch: {
        status: "approved",
        approverUid: input.actor.uid,
        approvedAt,
      },
      result: true,
    };
  });
  if (!approval) throw new Error("This export request is no longer pending approval.");
  return { ok: true as const, exportId: input.exportId, approvedAt };
}
