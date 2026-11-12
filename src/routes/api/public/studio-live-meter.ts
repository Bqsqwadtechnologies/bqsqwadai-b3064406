import { createFileRoute } from "@tanstack/react-router";

/**
 * Charges every running live stream once a minute, on the server, whether or not
 * anyone has the Live screen open. Only bills real elapsed time since the last
 * charge, so extra calls never over-charge. Streams out of balance are ended.
 */
export const Route = createFileRoute("/api/public/studio-live-meter")({
  server: { handlers: { POST: ({ request }) => guarded(request), GET: ({ request }) => guarded(request) } },
});

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Only the scheduler holding BILLING_CRON_SECRET may run the billing meter. */
async function guarded(request: Request): Promise<Response> {
  const secret = process.env["BILLING_CRON_SECRET"];
  if (!secret) return new Response("Not configured", { status: 503 });
  const header =
    request.headers.get("x-cron-secret") ??
    (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const provided = header || (new URL(request.url).searchParams.get("key") ?? "");
  if (!provided || !safeEqual(provided, secret)) return new Response("Unauthorized", { status: 401 });
  return run();
}

async function run(): Promise<Response> {
  const fb = await import("@/lib/firebase-admin.server");
  const { chargeLiveElapsed } = await import("@/lib/live-studio.functions");
  const rows = await fb.adminQuery({
    from: [{ collectionId: "studioLiveSessions" }],
    where: { fieldFilter: { field: { fieldPath: "live" }, op: "EQUAL", value: { booleanValue: true } } },
    limit: 500,
  } as never);
  let charged = 0;
  for (const r of rows) {
    const orgId = String(r.orgId ?? ""), broadcastId = String(r.broadcastId ?? "");
    if (!orgId || !broadcastId || r.charged === true) continue;
    const actor = { uid: String(r.startedBy ?? "system"), email: null, emailVerified: true, name: null, picture: null, isAdmin: r.startedByAdmin === true, isSuperAdmin: false };
    try { await chargeLiveElapsed(actor as never, orgId, broadcastId, false); charged++; } catch (e) { console.error("live meter", orgId, broadcastId, e); }
  }
  return Response.json({ ok: true, sessions: charged });
}
