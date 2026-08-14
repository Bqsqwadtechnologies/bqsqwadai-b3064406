/**
 * Account & data deletion request workflow.
 *
 * Deletion is NOT automatic. A request is recorded in Firestore
 * (`deletionRequests/*`) in `pending_verification` state and only becomes
 * `verified` once the requester clicks the link emailed to the account
 * address. This means nobody can queue a deletion for an address they do not
 * control simply by typing it into the public form.
 */
import { createHash, randomBytes } from "crypto";

export type DeletionRequestRecord = {
  email: string;
  reason: string;
  status: "pending_verification" | "verified" | "completed" | "cancelled";
  tokenHash: string;
  createdAt: string;
  verifiedAt?: string;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function requestId(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
}

/** Records (or refreshes) a deletion request and emails the verification link. */
export async function createDeletionRequest(input: {
  email: string;
  reason: string;
  origin: string;
}): Promise<{ id: string; emailed: boolean }> {
  const { adminSetDoc } = await import("./firebase-admin.server");
  const email = input.email.trim().toLowerCase();
  const id = requestId(email);
  const token = randomBytes(32).toString("hex");

  await adminSetDoc(`deletionRequests/${id}`, {
    email,
    reason: input.reason.slice(0, 2000),
    status: "pending_verification",
    tokenHash: hashToken(token),
    createdAt: new Date().toISOString(),
  });

  const base = /^https:\/\/[a-z0-9.-]+$/i.test(input.origin)
    ? input.origin
    : "https://bqsqwadai.com";
  const link = `${base}/delete-account?id=${id}&token=${token}`;

  const { sendBillingEmail } = await import("./billing-email.server");
  const emailed = await sendBillingEmail({
    to: email,
    subject: "Confirm your BQ Sqwad AI deletion request",
    heading: "Confirm account deletion",
    lines: [
      "We received a request to delete the BQ Sqwad AI account linked to this email address.",
      `Confirm the request here: <a href="${link}">${link}</a>`,
      "If you did not make this request you can safely ignore this email — nothing will be deleted.",
    ],
    idempotencyKey: `deletion-verify-${id}-${Date.now()}`,
  });

  return { id, emailed };
}

/** Marks a deletion request verified when the emailed token matches. */
export async function verifyDeletionRequest(
  id: string,
  token: string,
): Promise<{ ok: boolean; email?: string }> {
  const { adminGetDoc, adminSetDoc } = await import("./firebase-admin.server");
  const doc = await adminGetDoc(`deletionRequests/${id}`);
  if (!doc) return { ok: false };
  const stored = typeof doc["tokenHash"] === "string" ? (doc["tokenHash"] as string) : "";
  if (!stored || stored !== hashToken(token)) return { ok: false };

  const email = typeof doc["email"] === "string" ? (doc["email"] as string) : "";
  await adminSetDoc(`deletionRequests/${id}`, {
    ...doc,
    status: "verified",
    verifiedAt: new Date().toISOString(),
  });
  return { ok: true, email };
}