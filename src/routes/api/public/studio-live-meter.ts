import { createFileRoute } from "@tanstack/react-router";

/**
 * Charges every running live stream once a minute, on the server, whether or not
 * anyone has the Live screen open. Only bills real elapsed time since the last
 * charge, so extra calls never over-charge. Streams out of balance are ended.
 */
export const Route = createFileRoute("/api/public/studio-live-meter")({
  server: { handlers: { POST: () => run(), GET: () => run() } },
});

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
