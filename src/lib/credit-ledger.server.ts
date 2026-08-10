/**
 * Administrator credit ledger operations — server only.
 *
 * Every movement of credits is an append-only entry in `creditTransactions`.
 * Nothing here ever edits the amount of an existing entry: a mistake is fixed
 * by writing an opposite entry that points back at the original, so the trail
 * always shows what happened AND what was done about it.
 *
 * Guarantees
 *  - the caller must be a verified administrator (checked by the caller)
 *  - a reason is mandatory and stored on both the entry and the audit log
 *  - reversal is idempotent: an entry can only ever be reversed once
 */
import {
  getTransaction,
  grantCredits,
  removeCredits,
  markTransactionReversed,
  newId,
  type CreditBalance,
  type LedgerEntry,
} from "@/lib/credits.server";
import { claimOnce } from "@/lib/guard.server";
import { logAudit } from "@/lib/audit.server";

export type AdminActor = { uid: string; email?: string | null };

/**
 * Administrator credit adjustment (add or take away) with a mandatory reason.
 * `idempotencyKey` makes a double-clicked or retried request safe.
 */
export async function adminAdjust(input: {
  actor: AdminActor;
  uid: string;
  credits: number;
  action: "grant" | "remove";
  reason: string;
  idempotencyKey?: string;
}): Promise<{ balance: CreditBalance; transactionId: string }> {
  const credits = Math.max(1, Math.round(input.credits));
  const reason = input.reason.trim();
  if (reason.length < 4) throw new Error("A reason is required for every credit adjustment.");

  if (input.idempotencyKey) {
    const fresh = await claimOnce("admin-credit-adjust", input.idempotencyKey, 3_600_000);
    if (!fresh) throw new Error("That adjustment was already applied.");
  }

  const transactionId = newId();
  const shared = {
    uid: input.uid,
    credits,
    reason,
    adminUid: input.actor.uid,
    adminEmail: input.actor.email ?? undefined,
    ledgerId: transactionId,
    note: `${input.action === "grant" ? "Granted" : "Removed"} by ${input.actor.email ?? input.actor.uid}`,
  };

  const balance =
    input.action === "grant"
      ? await grantCredits({ ...shared, feature: "admin-adjustment", type: "admin_grant" })
      : await removeCredits({ ...shared, feature: "admin-adjustment", type: "admin_adjustment" });

  await logAudit({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email ?? null,
    action: `admin.credits_${input.action}`,
    target: `users/${input.uid}`,
    amount: credits,
    metadata: { reason, transactionId },
  });

  return { balance, transactionId };
}

/**
 * Reverses a previous movement by writing the exact opposite entry. The original
 * is left untouched apart from a `reversed` marker pointing at the new entry.
 */
export async function adminReverse(input: {
  actor: AdminActor;
  transactionId: string;
  reason: string;
}): Promise<{ balance: CreditBalance; reversalId: string; original: LedgerEntry }> {
  const reason = input.reason.trim();
  if (reason.length < 4) throw new Error("A reason is required to reverse a transaction.");

  const original = await getTransaction(input.transactionId);
  if (!original) throw new Error("That transaction does not exist.");
  if (original.reversed) throw new Error("That transaction has already been reversed.");
  if (original.type === "admin_reversal") throw new Error("A reversal cannot itself be reversed.");
  if (original.credits === 0) throw new Error("That transaction did not move any credits.");

  // One reversal per transaction, even under concurrent admin clicks.
  const fresh = await claimOnce("admin-credit-reverse", original.id, 10 * 365 * 24 * 3600 * 1000);
  if (!fresh) throw new Error("That transaction has already been reversed.");

  const reversalId = newId();
  const amount = Math.abs(original.credits);
  const shared = {
    uid: original.uid,
    credits: amount,
    reason,
    adminUid: input.actor.uid,
    adminEmail: input.actor.email ?? undefined,
    relatedTransactionId: original.id,
    ledgerId: reversalId,
    note: `Reversal of ${original.id} (${original.feature}) by ${input.actor.email ?? input.actor.uid}`,
  };

  // A spend is reversed by giving the credits back; a grant by taking them away.
  const balance =
    original.credits < 0
      ? await grantCredits({ ...shared, feature: original.feature, type: "admin_reversal" })
      : await removeCredits({ ...shared, feature: original.feature, type: "admin_reversal" });

  await markTransactionReversed(original.id, reversalId, input.actor.uid);
  await logAudit({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email ?? null,
    action: "admin.credits_reverse",
    target: `creditTransactions/${original.id}`,
    amount,
    metadata: { reason, reversalId, uid: original.uid, feature: original.feature },
  });

  return { balance, reversalId, original };
}
