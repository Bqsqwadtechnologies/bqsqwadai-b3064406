/**
 * Scheduled referral competition finalisation.
 *
 * Ranks the finished period, issues the configured rewards, archives the
 * snapshot and resets that period's points. Protected by a shared secret and
 * idempotent per period key, so a scheduler retry cannot pay twice.
 */
import { createFileRoute } from "@tanstack/react-router";
const PERIODS = ["daily", "weekly", "monthly"];
export const Route = createFileRoute("/api/public/referral-periods")({
    server: {
        handlers: {
            POST: async ({ request }) => {
                const secret = process.env["BILLING_CRON_SECRET"];
                const provided = request.headers.get("x-cron-secret") ??
                    new URL(request.url).searchParams.get("secret") ??
                    "";
                if (!secret || provided !== secret) {
                    return new Response("unauthorized", { status: 401 });
                }
                const requested = new URL(request.url).searchParams.get("period");
                const periods = PERIODS.filter((p) => !requested || p === requested);
                if (periods.length === 0)
                    return new Response("unknown period", { status: 400 });
                const { finalisePeriod } = await import("@/lib/referral-program.server");
                const results = {};
                for (const period of periods) {
                    // eslint-disable-next-line no-await-in-loop
                    results[period] = await finalisePeriod({ period }).catch((error) => ({
                        error: error instanceof Error ? error.message : "failed",
                    }));
                }
                return Response.json({ ok: true, results });
            },
        },
    },
});
