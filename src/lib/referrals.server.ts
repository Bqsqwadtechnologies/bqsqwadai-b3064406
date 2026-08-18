/**
 * Referral engine (server only).
 *
 * Firestore
 *  - users/{uid}.referralCode      permanent invite code (derived from userId)
 *  - users/{uid}.referredBy        referrer uid, written once at signup
 *  - referrals/{id}                one row per invited account
 */
import { adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { getPricing, grantCredits, newId } from "@/lib/credits.server";

export type ReferralRow = {
  id: string;
  referrerUid: string;
  referrerEmail: string;
  inviteeUid: string;
  inviteeEmail: string;
  status: "pending" | "verified" | "paid";
  creditsAwarded: number;
  createdAt: string;
  updatedAt?: string;
};

function codeFromUserId(userId: string, uid: string) {
  const raw = (userId || uid).replace(/[^A-Z0-9]/gi, "").toUpperCase();
  return raw.slice(-8) || uid.slice(0, 8).toUpperCase();
}

/** Returns (and lazily creates) the caller's permanent referral code. */
export async function ensureReferralCode(uid: string): Promise<string> {
  const profile = await adminGetDoc(`users/${uid}`);
  if (!profile) throw new Error("Account not found.");
  const existing = typeof profile.referralCode === "string" ? profile.referralCode : "";
  if (existing) return existing;
  const code = codeFromUserId(String(profile.userId ?? ""), uid);
  await adminSetDoc(`users/${uid}`, { referralCode: code, updatedAt: new Date() });
  return code;
}

async function findByCode(code: string) {
  const rows = await adminQuery({
    from: [{ collectionId: "users" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "referralCode" },
        op: "EQUAL",
        value: { stringValue: code.trim().toUpperCase() },
      },
    },
    limit: 1,
  });
  return rows[0] ?? null;
}

async function rowForInvitee(inviteeUid: string): Promise<ReferralRow | null> {
  const rows = await adminQuery({
    from: [{ collectionId: "referrals" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "inviteeUid" },
        op: "EQUAL",
        value: { stringValue: inviteeUid },
      },
    },
    limit: 1,
  });
  return rows[0] ? mapRow(rows[0]) : null;
}

function mapRow(r: Record<string, unknown>): ReferralRow {
  return {
    id: String(r.id ?? ""),
    referrerUid: String(r.referrerUid ?? ""),
    referrerEmail: String(r.referrerEmail ?? ""),
    inviteeUid: String(r.inviteeUid ?? ""),
    inviteeEmail: String(r.inviteeEmail ?? ""),
    status: (String(r.status ?? "pending") as ReferralRow["status"]) ?? "pending",
    creditsAwarded: Number(r.creditsAwarded) || 0,
    createdAt: String(r.createdAt ?? ""),
    updatedAt: r.updatedAt ? String(r.updatedAt) : undefined,
  };
}

/**
 * Link a brand-new account to the referrer behind `code`. Runs at most once per
 * invitee and never allows self-referral.
 */
export async function attachReferral(input: {
  inviteeUid: string;
  inviteeEmail: string;
  code: string;
}): Promise<{ linked: boolean; reason?: string; signupCredits: number }> {
  const pricing = await getPricing();
  if (!pricing.referrals.enabled) return { linked: false, reason: "disabled", signupCredits: 0 };

  const invitee = await adminGetDoc(`users/${input.inviteeUid}`);
  if (invitee?.referredBy) return { linked: false, reason: "already-linked", signupCredits: 0 };

  const referrer = await findByCode(input.code);
  if (!referrer) return { linked: false, reason: "unknown-code", signupCredits: 0 };
  const referrerUid = String(referrer.uid ?? referrer.id ?? "");
  if (!referrerUid || referrerUid === input.inviteeUid) {
    return { linked: false, reason: "self-referral", signupCredits: 0 };
  }

  const id = newId();
  await adminSetDoc(`referrals/${id}`, {
    referrerUid,
    referrerEmail: String(referrer.email ?? ""),
    inviteeUid: input.inviteeUid,
    inviteeEmail: input.inviteeEmail,
    status: "pending",
    creditsAwarded: 0,
    createdAt: new Date().toISOString(),
  });
  await adminSetDoc(`users/${input.inviteeUid}`, {
    referredBy: referrerUid,
    referralRowId: id,
    updatedAt: new Date(),
  });

  let signupCredits = 0;
  if (pricing.referrals.signupCredits > 0) {
    signupCredits = pricing.referrals.signupCredits;
    await grantCredits({
      uid: input.inviteeUid,
      credits: signupCredits,
      feature: "referral-welcome",
      note: "Welcome bonus for joining with an invite code",
    });
  }
  return { linked: true, signupCredits };
}

/** Pay the referrer once the invitee's email is verified. Idempotent. */
export async function rewardVerifiedInvitee(inviteeUid: string): Promise<void> {
  const pricing = await getPricing();
  if (!pricing.referrals.enabled || pricing.referrals.verifyCredits <= 0) return;
  const row = await rowForInvitee(inviteeUid);
  if (!row || row.status !== "pending") return;

  // Abuse guard: a single account can only ever be paid for a limited number of
  // referrals. The link is still recorded, it simply earns nothing beyond the cap.
  const cap = pricing.referrals.maxRewardedReferralsPerUser;
  if (cap > 0) {
    const existing = await listReferralsFor(row.referrerUid, cap + 1);
    const rewarded = existing.filter((r) => r.creditsAwarded > 0).length;
    if (rewarded >= cap) {
      await adminSetDoc(`referrals/${row.id}`, {
        status: "verified",
        updatedAt: new Date().toISOString(),
      });
      return;
    }
  }

  await adminSetDoc(`referrals/${row.id}`, {
    status: "verified",
    creditsAwarded: row.creditsAwarded + pricing.referrals.verifyCredits,
    updatedAt: new Date().toISOString(),
  });
  await grantCredits({
    uid: row.referrerUid,
    credits: pricing.referrals.verifyCredits,
    feature: "referral-verified",
    note: `Referral reward — ${row.inviteeEmail || row.inviteeUid} verified their email`,
  });
}

/** Extra reward when the invitee completes their first paid order. Idempotent. */
export async function rewardFirstPayment(inviteeUid: string, reference: string = "initial"): Promise<void> {
  const pricing = await getPricing();
  if (!pricing.referrals.enabled || pricing.referrals.firstPaymentCredits <= 0) return;
  
  const row = await rowForInvitee(inviteeUid);
  if (!row) return;

  // Ensure we only reward once per invitee for their "first" payment.
  // We use a deterministic event key to prevent ballooning on renewals.
  const rewardKey = `ref_pay_reward_${inviteeUid}`;
  const alreadyRewarded = await adminGetDoc(`referralEvents/${rewardKey}`).catch(() => null);
  if (alreadyRewarded || row.status === "paid") return;

  await adminSetDoc(`referralEvents/${rewardKey}`, {
    uid: row.referrerUid,
    inviteeUid,
    reference,
    createdAt: new Date().toISOString(),
  });

  await adminSetDoc(`referrals/${row.id}`, {
    status: "paid",
    creditsAwarded: (row.creditsAwarded || 0) + pricing.referrals.firstPaymentCredits,
    updatedAt: new Date().toISOString(),
  });
  await grantCredits({
    uid: row.referrerUid,
    credits: pricing.referrals.firstPaymentCredits,
    feature: "referral-first-payment",
    note: `Referral reward — ${row.inviteeEmail || row.inviteeUid} made their first purchase`,
  });
}


export async function listReferralsFor(referrerUid: string, limit = 200): Promise<ReferralRow[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "referrals" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "referrerUid" },
        op: "EQUAL",
        value: { stringValue: referrerUid },
      },
    },
    limit,
  });
  return rows.map(mapRow).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listAllReferrals(limit = 500): Promise<ReferralRow[]> {
  const rows = await adminQuery({ from: [{ collectionId: "referrals" }], limit });
  return rows.map(mapRow).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
