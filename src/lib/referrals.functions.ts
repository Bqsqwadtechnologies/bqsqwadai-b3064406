import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

/** The caller's invite code, link and reward history. */
export const getMyReferrals = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const referrals = await import("./referrals.server");
    const { getPricing } = await import("./credits.server");
    const [code, rows, pricing] = await Promise.all([
      referrals.ensureReferralCode(user.uid),
      referrals.listReferralsFor(user.uid),
      getPricing(),
    ]);
    return {
      code,
      settings: pricing.referrals,
      rows,
      totals: {
        invited: rows.length,
        verified: rows.filter((r) => r.status !== "pending").length,
        paid: rows.filter((r) => r.status === "paid").length,
        credits: rows.reduce((sum, r) => sum + r.creditsAwarded, 0),
      },
    };
  });

/** Called right after signup when the visitor arrived with `?ref=CODE`. */
export const claimReferralCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), code: z.string().trim().min(4).max(32) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { attachReferral } = await import("./referrals.server");
    return attachReferral({
      inviteeUid: user.uid,
      inviteeEmail: user.email ?? "",
      code: data.code,
    });
  });

/** Runs when a verified user signs in, so the referrer gets paid exactly once. */
export const settleReferralOnVerify = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    if (!user.emailVerified) return { ok: false };
    const { rewardVerifiedInvitee } = await import("./referrals.server");
    await rewardVerifiedInvitee(user.uid);
    return { ok: true };
  });
