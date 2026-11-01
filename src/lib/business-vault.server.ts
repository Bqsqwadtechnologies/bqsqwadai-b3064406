/**
 * Prompt K — Conversation vault (server-only). Clients forbidden.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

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
  if (entitlement.expiresAt && Date.parse(entitlement.expiresAt) <= now) {
    return { allowed: false, reason: "expired" };
  }
  return { allowed: true };
}

export function storageMeterView(
  storage: { planQuotaBytes?: number; addOnBytes?: number; usedBytes?: number; addonOfferThresholdPct?: number },
  planActive: boolean,
) {
  const total = Number(storage.planQuotaBytes || 0) + Number(storage.addOnBytes || 0);
  const used = Number(storage.usedBytes || 0);
  const percent = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  const threshold = Number(storage.addonOfferThresholdPct ?? 90);
  return {
    usedBytes: used,
    totalBytes: total,
    percent,
    showAddonOffer: planActive && percent >= threshold,
    showRenewalOnly: !planActive,
  };
}

export async function getBusinessStorage(businessId: string) {
  const doc = await adminGetDoc(`businessStorage/${businessId}`);
  return {
    planQuotaBytes: Number(doc?.planQuotaBytes || 0),
    addOnBytes: Number(doc?.addOnBytes || 0),
    usedBytes: Number(doc?.usedBytes || 0),
    addonOfferThresholdPct: Number(doc?.addonOfferThresholdPct ?? 90),
    updatedAt: typeof doc?.updatedAt === "string" ? doc.updatedAt : null,
  };
}

/** Two-person vault export request (admin only). */
export async function requestVaultExport(input: {
  requesterUid: string;
  businessId: string;
  threadId?: string;
  reasonType: "court_order" | "legal_request" | "data_subject";
  referenceNumber: string;
  requesterIdentity: string;
}) {
  const id = `export_${Date.now()}`;
  await adminSetDoc(`vaultExports/${id}`, {
    ...input,
    id,
    status: "pending_approval",
    approverUid: null,
    createdAt: new Date().toISOString(),
  });
  return { id, status: "pending_approval" };
}

export async function approveVaultExport(input: {
  exportId: string;
  approverUid: string;
  requesterUid: string;
}) {
  if (input.approverUid === input.requesterUid) {
    throw new Error("Second admin required; requester cannot approve own export.");
  }
  await adminSetDoc(`vaultExports/${input.exportId}`, {
    status: "approved",
    approverUid: input.approverUid,
    approvedAt: new Date().toISOString(),
  });
  return { ok: true };
}
