/**
 * Background credit reconciliation worker. Called by a scheduler (pg_cron,
 * Cloud Scheduler or any external cron). Public prefix, so the handler
 * authenticates the caller with the shared billing cron secret and never
 * returns user data.
 */
import { createFileRoute } from "@tanstack/react-router";
function timingSafeEqual(a, b) {
    if (a.length !== b.length)
        return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1)
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}
async function handle(request) {
    const secret = process.env["BILLING_CRON_SECRET"];
    if (!secret)
        return new Response("Not configured", { status: 503 });
    const header = request.headers.get("x-cron-secret") ??
        (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const provided = header || (new URL(request.url).searchParams.get("key") ?? "");
    if (!provided || !timingSafeEqual(provided, secret)) {
        return new Response("Unauthorized", { status: 401 });
    }
    try {
        const { runCreditReconciliation } = await import("@/lib/reconciliation.server");
        const run = await runCreditReconciliation(400);
        return Response.json({
            ok: true,
            scanned: run.scanned,
            findings: run.findings.length,
            released: run.released,
            alerted: run.alerted,
            ranAt: run.ranAt,
        });
    }
    catch (error) {
        console.error("credit reconciliation run failed", error);
        return Response.json({ ok: false }, { status: 500 });
    }
}
export const Route = createFileRoute("/api/public/credit-reconcile")({
    server: {
        handlers: {
            GET: async ({ request }) => handle(request),
            POST: async ({ request }) => handle(request),
        },
    },
});
