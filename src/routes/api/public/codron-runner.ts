import { createFileRoute } from "@tanstack/react-router";

/**
 * BQ-Codron background runner. A scheduler calls this every minute with
 * BILLING_CRON_SECRET; each call advances autopilot tasks whose owner is not
 * currently driving them from a browser or the app, by one bounded, billed
 * segment. Tasks stop on their own when finished, out of credits, over the
 * user's credit limit or past their time limit.
 */
export const Route = createFileRoute("/api/public/codron-runner")({
  server: {
    handlers: { POST: ({ request }) => guarded(request), GET: ({ request }) => guarded(request) },
  },
});

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function guarded(request: Request): Promise<Response> {
  const secret = process.env["BILLING_CRON_SECRET"];
  if (!secret) return new Response("Not configured", { status: 503 });
  const header =
    request.headers.get("x-cron-secret") ??
    (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const provided = header || (new URL(request.url).searchParams.get("key") ?? "");
  if (!provided || !safeEqual(provided, secret))
    return new Response("Unauthorized", { status: 401 });
  return run();
}

/** A browser/app that pinged within this window is driving the task itself. */
const CLIENT_ACTIVE_MS = 3 * 60_000;
const TICK_BUDGET_MS = 110_000;

async function run(): Promise<Response> {
  const fb = await import("@/lib/firebase-admin.server");
  const { runBackgroundSegment } = await import("@/lib/codron-agent.server");
  const rows = await fb.adminQuery({
    from: [{ collectionId: "codronSessions" }],
    // Only running autopilot tasks (equality-only filters need no extra index),
    // so the per-minute runner does not read every finished session.
    where: {
      compositeFilter: {
        op: "AND",
        filters: [
          {
            fieldFilter: {
              field: { fieldPath: "autopilot" },
              op: "EQUAL",
              value: { booleanValue: true },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "status" },
              op: "EQUAL",
              value: { stringValue: "running" },
            },
          },
        ],
      },
    },
    limit: 200,
  } as never);
  const now = Date.now();
  const due = rows
    .filter((r) => String(r.status) === "running")
    .filter((r) => !(Date.parse(String(r.leaseUntil ?? "")) > now))
    .filter((r) => !(now - (Date.parse(String(r.heartbeatAt ?? "")) || 0) < CLIENT_ACTIVE_MS))
    .sort((a, b) => String(a.updatedAt ?? "").localeCompare(String(b.updatedAt ?? "")));
  const started = Date.now();
  const results: unknown[] = [];
  for (const r of due) {
    const remaining = TICK_BUDGET_MS - (Date.now() - started);
    if (remaining < 30_000) break;
    results.push(
      await runBackgroundSegment(String(r.uid), String(r.id), {
        maxSteps: 12,
        maxMs: Math.min(90_000, remaining - 20_000),
      }),
    );
  }
  return new Response(JSON.stringify({ ok: true, due: due.length, ran: results.length, results }), {
    headers: { "content-type": "application/json" },
  });
}
