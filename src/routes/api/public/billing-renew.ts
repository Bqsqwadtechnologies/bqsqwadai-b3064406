/**
 * Auto-renewal worker. Called by a scheduler (pg_cron, Cloud Scheduler, or any
 * external cron) to convert ended trials into paid subscriptions and to renew
 * paid periods from the stored card authorisation.
 *
 * Public prefix, so the handler itself authenticates the caller with a shared
 * secret and never returns any user data.
 */
import { createFileRoute } from "@tanstack/react-router";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function handle(request: Request): Promise<Response> {
  const secret = process.env["BILLING_CRON_SECRET"];
  if (!secret) return new Response("Not configured", { status: 503 });

  const header =
    request.headers.get("x-cron-secret") ??
    (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  // Fallback for URL-only schedulers that cannot send custom headers.
  const provided = header || (new URL(request.url).searchParams.get("key") ?? "");
  if (!provided || !timingSafeEqual(provided, secret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const { runRenewals, runTrialReminders, retryPendingRefunds } =
      await import("@/lib/billing.server");
    const { expireCustomPlans } = await import("@/lib/admin-tags-tasks.server");
    const { runDailyAlerts } = await import("@/lib/alerts.server");
    // The existing authenticated scheduler is also the canonical lifecycle
    // runner for Contact Sales plans and account expiry/usage notifications.
    // Reminders run before renewals; expiry runs before daily alert delivery.
    const reminders = await runTrialReminders();
    const result = await runRenewals();
    const expiredCustomPlans = await expireCustomPlans();
    const alerts = await runDailyAlerts();
    const refunds = await retryPendingRefunds();
    return Response.json({
      ok: true,
      ...result,
      reminded: reminders.sent,
      expiredCustomPlans,
      expiryAlerts: alerts.expiry,
      usageAlerts: alerts.usage,
      refunded: refunds.refunded,
    });
  } catch (error) {
    console.error("billing renewal run failed", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/billing-renew")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});
