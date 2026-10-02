import { createFileRoute } from "@tanstack/react-router";

/**
 * Daily alerts: plan expiry warnings and the 24-hour usage summary (credits and
 * pay-as-you-go). Safe to call more than once — every alert is de-duplicated per day.
 */
export const Route = createFileRoute("/api/public/daily-alerts")({
  server: {
    handlers: {
      POST: async () => {
        const { runDailyAlerts } = await import("@/lib/alerts.server");
        return Response.json({ ok: true, ...(await runDailyAlerts()) });
      },
    },
  },
});
