/**
 * Secure customer verification handoff (Prompt I Business AI).
 * OTP / BVN / NIN never enter the chat model. Links are single-use and expire.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

const DEFAULT_TTL_MS = 15 * 60 * 1000;

function secret(): string {
  const s = process.env.BUSINESS_VERIFICATION_HMAC_SECRET || process.env.SESSION_SECRET || "";
  if (!s || s.length < 16) {
    throw new Error("BUSINESS_VERIFICATION_HMAC_SECRET is not configured.");
  }
  return s;
}

export type VerificationKind = "otp" | "bvn" | "nin" | "dob_change" | "open_account";

export type VerificationSession = {
  id: string;
  workspaceId: string;
  agentId: string;
  kind: VerificationKind;
  status: "pending" | "completed" | "expired" | "revoked";
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
};

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export async function createVerificationLink(input: {
  workspaceId: string;
  agentId: string;
  kind: VerificationKind;
  baseUrl: string;
  ttlMs?: number;
}): Promise<{ url: string; session: VerificationSession }> {
  const id = randomBytes(16).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (input.ttlMs ?? DEFAULT_TTL_MS)).toISOString();
  const session: VerificationSession = {
    id,
    workspaceId: input.workspaceId,
    agentId: input.agentId,
    kind: input.kind,
    status: "pending",
    expiresAt,
    usedAt: null,
    createdAt: now.toISOString(),
  };
  await adminSetDoc(`businessWorkspaces/${input.workspaceId}/verifications/${id}`, {
    ...session,
    // Never store OTP/BVN/NIN here — only the handoff metadata.
  });
  const sig = sign(`${id}.${expiresAt}`);
  const url = `${input.baseUrl.replace(/\/$/, "")}/verify/${id}?sig=${sig}`;
  return { url, session };
}

export async function consumeVerification(
  id: string,
  sig: string,
): Promise<{ ok: true; session: VerificationSession } | { ok: false; reason: string }> {
  const row = await adminGetDoc(`businessWorkspaces/_lookup_unused`);
  void row;
  // Locate by scanning is avoided: callers pass workspaceId when known; fallback path uses id only under verifications index if present.
  // Primary path: client posts workspaceId + id + sig.
  return { ok: false, reason: "use_consumeVerificationInWorkspace" };
}

export async function consumeVerificationInWorkspace(input: {
  workspaceId: string;
  id: string;
  sig: string;
}): Promise<{ ok: true; session: VerificationSession } | { ok: false; reason: string }> {
  const path = `businessWorkspaces/${input.workspaceId}/verifications/${input.id}`;
  const doc = await adminGetDoc(path);
  if (!doc) return { ok: false, reason: "not_found" };
  const expiresAt = String(doc.expiresAt ?? "");
  const expected = sign(`${input.id}.${expiresAt}`);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(input.sig || ""));
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "invalid_signature" };
  }
  if (String(doc.status) !== "pending") return { ok: false, reason: "already_used_or_revoked" };
  if (Date.parse(expiresAt) <= Date.now()) {
    await adminSetDoc(path, { status: "expired", updatedAt: new Date().toISOString() });
    return { ok: false, reason: "expired" };
  }
  const usedAt = new Date().toISOString();
  await adminSetDoc(path, { status: "completed", usedAt, updatedAt: usedAt });
  return {
    ok: true,
    session: {
      id: input.id,
      workspaceId: input.workspaceId,
      agentId: String(doc.agentId ?? ""),
      kind: doc.kind as VerificationKind,
      status: "completed",
      expiresAt,
      usedAt,
      createdAt: String(doc.createdAt ?? usedAt),
    },
  };
}

/** Audit line — no secrets. */
export async function appendBusinessAudit(
  workspaceId: string,
  entry: { action: string; actorUid?: string; meta?: Record<string, unknown> },
): Promise<void> {
  const id = randomBytes(8).toString("hex");
  await adminSetDoc(`businessWorkspaces/${workspaceId}/audit/${id}`, {
    id,
    action: entry.action,
    actorUid: entry.actorUid ?? null,
    meta: entry.meta ?? {},
    at: new Date().toISOString(),
  });
}
