/**
 * Referral programme data for the BQ Sqwad AI Android app.
 *
 * The app can read the caller's own permanent code, points, history and the
 * admin-controlled programme configuration. Rewards are never awarded from the
 * app: only the existing server-side attribution and reward logic can grant
 * anything, so a phone cannot claim points for itself.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

export const Route = createFileRoute("/api/native/referrals")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        withNativeUser(request, async (user) => {
          const { ensureReferralProfile, getReferralConfig, listEvents, listMyClaims, listRewards } =
            await import("@/lib/referral-program.server");

          const profile = await ensureReferralProfile({
            uid: user.uid,
            email: user.email,
            name: user.name,
            picture: user.picture,
          });

          const [config, events, claims, rewards] = await Promise.all([
            getReferralConfig().catch(() => null),
            listEvents(user.uid, 50).catch(() => []),
            listMyClaims(user.uid).catch(() => []),
            listRewards({ uid: user.uid, limit: 50 }).catch(() => []),
          ]);

          return Response.json({
            profile,
            config,
            events,
            claims,
            rewards,
            link: profile.code ? `https://bqsqwadai.com/ref/${profile.code}` : null,
          });
        }),
    },
  },
});
