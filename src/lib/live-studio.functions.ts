/** Organization AI Studio API. Every handler verifies the Firebase ID token and the caller's studio role. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const token = z.string().min(20);
const id = z.string().min(1).max(128);

async function user(idToken: string) {
  const { verifyIdToken } = await import("@/lib/firebase-admin.server");
  return verifyIdToken(idToken);
}
const studio = () => import("@/lib/live-studio.server");
const yt = () => import("@/lib/youtube.server");
const payg = () => import("@/lib/studio-payg.server");

async function audit(actor: { uid: string; email: string | null }, action: string, target: string, metadata?: Record<string, unknown>) {
  const a = await import("@/lib/audit.server");
  await a.logAudit({ actorUid: actor.uid, actorEmail: actor.email, action, target, metadata });
}

function friendly<T>(p: Promise<T>): Promise<T> {
  return p.catch((e: unknown) => {
    throw new Error(e instanceof Error ? e.message : "Something went wrong.");
  });
}

export const getStudioState = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    const s = await (await studio()).studioState(u, data.orgId);
    const channel = await (await yt()).channelInfo(data.orgId);
    return { ...s, channel };
  })()));

const wsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  logoUrl: z.string().max(2000),
  isReligious: z.boolean(),
  theme: z.enum(["dark", "light"]),
  operators: z.array(z.string().max(200)).max(200),
  viewers: z.array(z.string().max(200)).max(500),
  saved: z.array(z.object({ id: z.string().max(40), trigger: z.string().max(80), text: z.string().max(600), kind: z.enum(["saved", "announcement", "lyrics", "giving"]) })).max(500),
  program: z.array(z.object({ id: z.string().max(40), title: z.string().max(160), kind: z.string().max(40), minutes: z.number().min(0).max(600), notes: z.string().max(1000), done: z.boolean() })).max(200),
  media: z.array(z.object({ id: z.string().max(40), title: z.string().max(160), kind: z.enum(["video", "image", "song", "background", "logo", "other"]), url: z.string().max(2000), sizeMb: z.number().min(0).max(100000) })).max(1000),
  cameras: z.array(z.object({ id: z.string().max(40), name: z.string().max(80), kind: z.enum(["phone", "webcam", "encoder", "rtmp", "srt"]), notes: z.string().max(500), backup: z.boolean() })).max(64),
  outputs: z.array(z.object({ id: z.string().max(40), name: z.string().max(80), platform: z.enum(["facebook", "youtube", "tiktok", "instagram", "x", "restream", "castr", "streamyard", "hardware", "other"]), watchUrl: z.string().max(500), notes: z.string().max(500) })).max(40).default([]),
  lowerThird: z.object({ position: z.enum(["bottom", "top", "side", "full"]), fontSize: z.number().min(10).max(120), textColor: z.string().max(40), background: z.string().max(60), animation: z.enum(["fade", "slide", "none"]), durationSec: z.number().min(1).max(120), mode: z.enum(["approve", "auto"]), translation: z.string().max(20) }),
  watchPageEnabled: z.boolean(),
  givingUrl: z.string().max(500),
  prayerUrl: z.string().max(500),
});

export const saveStudioWorkspace = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, ws: wsSchema }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    const s = await studio();
    const access = await s.requireStudio(u, data.orgId, "operator");
    const ws = { ...access.ws, ...data.ws, orgId: data.orgId, updatedAt: "" };
    // Only owners change roles, identity or public settings.
    if (access.studioRole !== "owner") {
      ws.operators = access.ws.operators; ws.viewers = access.ws.viewers; ws.name = access.ws.name;
      ws.logoUrl = access.ws.logoUrl; ws.isReligious = access.ws.isReligious; ws.watchPageEnabled = access.ws.watchPageEnabled;
    }
    const lim = access.limits;
    if (lim && lim.cameras > 0 && ws.cameras.length > lim.cameras) throw new Error(`Your plan allows ${lim.cameras} camera sources.`);
    const used = ws.media.reduce((t, m) => t + m.sizeMb, 0);
    if (lim && lim.storageMb > 0 && used > lim.storageMb) throw new Error("Storage capacity is full. Remove media or add a storage add-on.");
    const prevIds = new Set(access.ws.media.map((m) => m.id));
    const addedMb = ws.media.filter((m) => !prevIds.has(m.id)).reduce((t, m) => t + m.sizeMb, 0);
    const pg = await payg();
    if (addedMb > 0) await pg.ensureBalance(u, data.orgId, "storage_gb", addedMb / 1024);
    await s.saveWorkspace(ws);
    if (addedMb > 0) await pg.charge(u, data.orgId, "storage_gb", Math.round((addedMb / 1024) * 1000) / 1000, "Media added");
    await audit(u, "studio.workspace.saved", data.orgId);
    return { ok: true as const };
  })()));

/* -------------------------------- YouTube -------------------------------- */

export const startYouTubeConnect = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, origin: z.string().url().max(200) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "owner", "studio_youtube");
    const origin = new URL(data.origin).origin;
    if (!/^https:\/\/([a-z0-9-]+\.)*(bqsqwadai\.com|lovable\.app)$|^http:\/\/localhost(:\d+)?$/.test(origin)) throw new Error("Unsupported site address.");
    return { url: await (await yt()).buildAuthUrl(data.orgId, u.uid, origin) };
  })()));

export const disconnectYouTube = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "owner", "studio_youtube");
    await (await yt()).disconnect(data.orgId);
    await audit(u, "studio.youtube.disconnected", data.orgId);
    return { ok: true as const };
  })()));

export const listYouTubeBroadcasts = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer", "studio_youtube");
    return { broadcasts: await (await yt()).listBroadcasts(data.orgId) };
  })()));

const privacy = z.enum(["public", "unlisted", "private"]);

export const createYouTubeBroadcast = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: token, orgId: id,
    title: z.string().trim().min(1).max(100), description: z.string().max(5000), privacy,
    scheduledStart: z.string().datetime(), latency: z.enum(["normal", "low", "ultraLow"]),
    autoStart: z.boolean(), autoStop: z.boolean(), dvr: z.boolean(),
  }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_youtube");
    const { idToken: _t, orgId, ...input } = data;
    const pg = await payg();
    await pg.ensureBalance(u, orgId, "broadcast", 1);
    const b = await (await yt()).createBroadcast(orgId, input);
    await pg.charge(u, orgId, "broadcast", 1, `Broadcast ${b.id}`);
    await audit(u, "studio.youtube.broadcast.created", b.id, { title: b.title });
    return b;
  })()));

export const updateYouTubeBroadcast = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id, title: z.string().trim().min(1).max(100), description: z.string().max(5000), privacy, scheduledStart: z.string().datetime() }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_youtube");
    return (await yt()).updateBroadcast(data.orgId, data.broadcastId, data);
  })()));

export const deleteYouTubeBroadcast = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_youtube");
    await (await yt()).deleteBroadcast(data.orgId, data.broadcastId);
    await audit(u, "studio.youtube.broadcast.deleted", data.broadcastId);
    return { ok: true as const };
  })()));

export const transitionYouTubeBroadcast = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id, status: z.enum(["testing", "live", "complete"]) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_youtube");
    const pg = await payg();
    const fb = await import("@/lib/firebase-admin.server");
    const sessionPath = `studioLiveSessions/${data.orgId}__${data.broadcastId}`;
    // Going live needs at least a few minutes of streaming in the balance.
    if (data.status === "live") await pg.ensureBalance(u, data.orgId, "streaming_hour", 5 / 60);
    const b = await (await yt()).transition(data.orgId, data.broadcastId, data.status);
    if (data.status === "live") {
      const t = new Date().toISOString();
      await fb.adminSetDoc(sessionPath, { orgId: data.orgId, broadcastId: data.broadcastId, title: b.title, startedAt: t, lastChargedAt: t, charged: false, live: true, startedBy: u.uid, startedByAdmin: !!(u.isAdmin || u.isSuperAdmin) } as never, false);
    } else if (data.status === "complete") {
      // Charge the last few seconds since the previous live charge.
      await chargeLiveElapsed(u, data.orgId, data.broadcastId, true).catch(() => undefined);
    }
    await audit(u, `studio.youtube.${data.status}`, data.broadcastId);
    return b;
  })()));

/**
 * Charges streaming time while the stream is running (called every minute by the
 * Live screen). Each call bills only the time since the last charge. If the
 * balance runs out, the stream is ended so nobody streams unpaid.
 */
export async function chargeLiveElapsed(u: Awaited<ReturnType<typeof user>>, orgId: string, broadcastId: string, final: boolean) {
  const pg = await payg();
  const fb = await import("@/lib/firebase-admin.server");
  const sessionPath = `studioLiveSessions/${orgId}__${broadcastId}`;
  const sess = await fb.adminGetDoc(sessionPath);
  let ended = false;
  if (sess && sess.charged !== true && sess.startedAt) {
    const from = new Date(String(sess.lastChargedAt ?? sess.startedAt)).getTime();
    let nowMs = Date.now();
    let streamOver = false;
    const self = sess.source === "self";
    if (!final && self) {
      // Self-connected service: bill only while the Studio Output page is open in the church's encoder.
      const oa = await fb.adminGetDoc(`studioOnAir/${orgId}`);
      const seen = Number(oa?.lastSeenAt ?? 0);
      if (!seen || nowMs - seen > 180_000) {
        streamOver = true; final = true;
        nowMs = Math.max(from, Math.min(nowMs, seen || from));
      }
    } else if (!final) {
      // Never bill on a timer alone: ask YouTube whether the broadcast is still live.
      let lc: { found: boolean; lifeCycle: string; actualEndTime: string | null } | null = null;
      try { lc = await (await yt()).broadcastLifecycle(orgId, broadcastId); } catch { lc = null; }
      if (!lc) {
        // YouTube unreachable: skip this tick. The next successful check bills the real elapsed time.
        const acct0 = await pg.getAccount(orgId);
        return { ended: false, payg: acct0.mode === "payg", balance: acct0.balance, currency: (await pg.getSettings()).currency, minutesLeft: null, low: false };
      }
      if (!["live", "liveStarting", "testing", "testStarting"].includes(lc.lifeCycle)) {
        // Stream ended on YouTube (encoder stopped, ended elsewhere, deleted): bill only up to its real end.
        streamOver = true;
        final = true;
        const endMs = lc.actualEndTime ? new Date(lc.actualEndTime).getTime() : from;
        nowMs = Math.max(from, Math.min(nowMs, endMs));
      }
    }
    const hours = Math.max(0, (nowMs - from) / 3_600_000);
    const qty = Math.round(hours * 100000) / 100000;
    try {
      if (qty > 0) await pg.charge(u, orgId, "streaming_hour", qty, `Live ${broadcastId}`);
      await fb.adminSetDoc(sessionPath, { lastChargedAt: new Date(nowMs).toISOString(), ...(final ? { charged: true, live: false, endedAt: new Date(nowMs).toISOString(), ...(streamOver ? (self ? { outputLost: true } : { endedOnYouTube: true }) : {}) } : {}) } as never);
    } catch (e) {
      if (!(e instanceof pg.DepositRequiredError)) throw e;
      // Out of balance: stop the stream now.
      await fb.adminSetDoc(sessionPath, { charged: true, live: false, endedAt: new Date(nowMs).toISOString(), stoppedForBalance: true } as never);
      if (!final && !self) {
        await (await yt()).transition(orgId, broadcastId, "complete").catch(() => undefined);
        await audit(u, "studio.payg.stream.stopped_low_balance", broadcastId);
      }
      ended = true;
    }
    if (streamOver) ended = true;
    if (self && (final || ended)) {
      const sh = await fb.adminGetDoc(`studioShow/${orgId}`);
      if (sh && String(sh.sessionId ?? "") === broadcastId) await fb.adminSetDoc(`studioShow/${orgId}`, { running: false, updatedAt: new Date().toISOString() } as never);
    }
  }
  const acct = await pg.getAccount(orgId);
  const s = await pg.getSettings();
  const hourly = acct.mode === "payg" ? await pg.quote("streaming_hour", 1) : null;
  const minutesLeft = hourly && hourly > 0 ? Math.floor((acct.balance / hourly) * 60) : null;
  const low = acct.mode === "payg" && ((minutesLeft !== null && minutesLeft <= 15) || (s.minDeposit > 0 && acct.balance < s.minDeposit));
  if (acct.mode === "payg") await (await import("@/lib/alerts.server")).checkLowPayg(orgId, { balance: acct.balance, currency: s.currency, minutesLeft, live: !ended }).catch(() => undefined);
  return { ended, payg: acct.mode === "payg", balance: acct.balance, currency: s.currency, minutesLeft, low };
}

export const chargeLiveStream = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer", "studio_youtube");
    return chargeLiveElapsed(u, data.orgId, data.broadcastId, false);
  })()));

/** Balance summary for low-balance warnings anywhere in the Studio. */
export const getStudioBalance = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer");
    const pg = await payg();
    const acct = await pg.getAccount(data.orgId);
    const s = await pg.getSettings();
    const hourly = acct.mode === "payg" ? await pg.quote("streaming_hour", 1) : null;
    const minutesLeft = hourly && hourly > 0 ? Math.floor((acct.balance / hourly) * 60) : null;
    const low = acct.mode === "payg" && ((minutesLeft !== null && minutesLeft <= 15) || (s.minDeposit > 0 && acct.balance < s.minDeposit));
    return { payg: acct.mode === "payg", balance: acct.balance, currency: s.currency, minutesLeft, low };
  })()));

export const setYouTubeThumbnail = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id, dataUrl: z.string().max(3_000_000) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_youtube");
    await (await yt()).setThumbnail(data.orgId, data.broadcastId, data.dataUrl);
    return { ok: true as const };
  })()));

export const getYouTubeHealth = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id, streamId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer", "studio_youtube");
    const h = await (await yt()).health(data.orgId, data.broadcastId, data.streamId);
    // Remember the real peak audience for the service analytics.
    if (h.concurrentViewers != null) {
      const fb = await import("@/lib/firebase-admin.server");
      const p = `studioLiveSessions/${data.orgId}__${data.broadcastId}`;
      const s = await fb.adminGetDoc(p).catch(() => null);
      if (s && h.concurrentViewers > Number(s.peakViewers ?? -1)) await fb.adminSetDoc(p, { peakViewers: h.concurrentViewers } as never).catch(() => undefined);
    }
    return h;
  })()));

/** Current YouTube state of one broadcast (used while starting a stream). */
export const getBroadcastState = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer", "studio_youtube");
    return (await yt()).broadcastLifecycle(data.orgId, data.broadcastId);
  })()));

/**
 * Pre-stream check in one round trip: channel, broadcast, encoder signal,
 * stream health, balance for the first part of the service.
 */
export const studioPreflight = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, broadcastId: id, streamId: z.string().max(128) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer", "studio_youtube");
    const items: import("@/lib/studio-schema").PreflightItem[] = [];
    const y = await yt();
    const [lc, h] = await Promise.all([
      y.broadcastLifecycle(data.orgId, data.broadcastId).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "YouTube unreachable" })),
      data.streamId ? y.health(data.orgId, data.broadcastId, data.streamId).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "No stream" })) : Promise.resolve({ error: "No stream is bound to this broadcast." }),
    ]);
    const lcOk = !("error" in lc) && lc.found;
    items.push({ id: "channel", label: "YouTube connected", ok: !("error" in lc), detail: "error" in lc ? lc.error : "Channel access is working.", blocking: true });
    items.push({ id: "broadcast", label: "Broadcast ready", ok: lcOk && ["ready", "testing", "live", "created"].includes((lc as { lifeCycle: string }).lifeCycle), detail: lcOk ? `YouTube status: ${(lc as { lifeCycle: string }).lifeCycle}` : "Broadcast not found.", blocking: true });
    const hOk = !("error" in h);
    items.push({ id: "encoder", label: "Encoder sending video", ok: hOk && (h as { status: string }).status === "active", detail: hOk ? ((h as { status: string }).status === "active" ? "Video is arriving at YouTube." : "Start streaming in OBS / vMix with the key below.") : (h as { error: string }).error, blocking: true });
    items.push({ id: "health", label: "Stream health", ok: hOk && ["good", "ok"].includes((h as { health: string }).health), detail: hOk ? `Health: ${(h as { health: string }).health}${(h as { issues: unknown[] }).issues.length ? ` · ${(h as { issues: unknown[] }).issues.length} issue(s)` : ""}` : "Waiting for signal.", blocking: false });
    const pg = await payg();
    const acct = await pg.getAccount(data.orgId);
    if (acct.mode === "payg") {
      const s = await pg.getSettings();
      const hourly = await pg.quote("streaming_hour", 1);
      const mins = hourly && hourly > 0 ? Math.floor((acct.balance / hourly) * 60) : null;
      const bypass = acct.testMode && (u.isAdmin || u.isSuperAdmin);
      items.push({ id: "balance", label: "Balance", ok: bypass || mins === null || mins >= 5, detail: bypass ? "Admin Test Mode — not charged." : mins === null ? "Streaming is not priced." : `${acct.balance.toFixed(2)} ${s.currency} · about ${mins} min of streaming`, blocking: !bypass });
    } else {
      items.push({ id: "balance", label: "Plan", ok: true, detail: "Covered by your organization plan.", blocking: false });
    }
    return { items, ready: items.every((i) => i.ok || !i.blocking), lifeCycle: lcOk ? (lc as { lifeCycle: string }).lifeCycle : "" };
  })()));

/** Per-service analytics from real sessions and the billing ledger. */
export const getStudioAnalytics = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer", "studio_analytics");
    const fb = await import("@/lib/firebase-admin.server");
    const rows = await fb.adminQuery({
      from: [{ collectionId: "studioLiveSessions" }],
      where: { fieldFilter: { field: { fieldPath: "orgId" }, op: "EQUAL", value: { stringValue: data.orgId } } },
      limit: 200,
    } as never).catch(() => [] as Record<string, unknown>[]);
    const ledger = await (await payg()).listLedger(data.orgId, 500);
    const services: import("@/lib/studio-schema").ServiceAnalytics[] = rows.map((r) => {
      const bid = String(r.broadcastId ?? "");
      const start = String(r.startedAt ?? "");
      const end = r.endedAt ? String(r.endedAt) : null;
      const ms = (end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime();
      const cost = ledger.filter((l) => l.meter === "streaming_hour" && l.note === `Live ${bid}`).reduce((t, l) => t - l.amount, 0);
      return { broadcastId: bid, title: String(r.title ?? bid), startedAt: start, endedAt: end, minutes: Math.max(0, Math.round(ms / 60000)), peakViewers: r.peakViewers == null ? null : Number(r.peakViewers), cost: Math.round(cost * 100) / 100, endedOnYouTube: r.endedOnYouTube === true, stoppedForBalance: r.stoppedForBalance === true };
    }).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const done = services.filter((s) => s.endedAt);
    const peaks = services.map((s) => s.peakViewers ?? 0);
    return {
      services,
      totals: {
        services: services.length,
        minutes: services.reduce((t, s) => t + s.minutes, 0),
        avgMinutes: done.length ? Math.round(done.reduce((t, s) => t + s.minutes, 0) / done.length) : 0,
        bestPeak: peaks.length ? Math.max(...peaks) : 0,
        cost: Math.round(services.reduce((t, s) => t + s.cost, 0) * 100) / 100,
        currency: (await (await payg()).getSettings()).currency,
      },
    };
  })()));

/** Bills live captions/verse detection for one minute of listening. */
export const chargeCaptionsMinute = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_lower_thirds");
    const pg = await payg();
    await pg.ensureBalance(u, data.orgId, "live_captions_minute", 1);
    return pg.charge(u, data.orgId, "live_captions_minute", 1, "Live captions");
  })()));


/* ------------------------------ Live AI tools ----------------------------- */

export const lookupVerse = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, reference: z.string().min(3).max(60), translation: z.string().max(20) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer", "studio_lower_thirds");
    const pg = await payg();
    await pg.ensureBalance(u, data.orgId, "verse_lookup", 1);
    const res = await fetch(`https://bible-api.com/${encodeURIComponent(data.reference)}?translation=${encodeURIComponent(data.translation.toLowerCase())}`);
    if (!res.ok) throw new Error("That verse could not be found.");
    const j = (await res.json()) as { reference: string; text: string; translation_name?: string };
    await pg.charge(u, data.orgId, "verse_lookup", 1, j.reference);
    return { reference: j.reference, text: j.text.replace(/\s+/g, " ").trim(), translation: j.translation_name ?? data.translation };
  })()));

export const extractKeyPoints = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, transcript: z.string().min(20).max(20000) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_lower_thirds");
    await (await payg()).ensureBalance(u, data.orgId, "ai_request", 1);
    const { generateText } = await import("ai");
    const { resolveChatModel } = await import("@/lib/ai-gateway.server");
    const resolved = resolveChatModel();
    if (!resolved) throw new Error("AI is not available right now.");
    const r = await generateText({
      model: resolved.model as never,
      system: "You extract up to 3 short key points (max 12 words each) from a sermon transcript for an on-screen lower third. Use only what was said. Output one point per line, no numbering.",
      prompt: data.transcript.slice(-6000),
    });
    await (await payg()).charge(u, data.orgId, "ai_request", 1, "Key points");
    return { points: r.text.split("\n").map((l) => l.replace(/^[-*•\d.\s]+/, "").trim()).filter(Boolean).slice(0, 3) };
  })()));

export const generateServiceSummary = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, transcript: z.string().min(50).max(60000), title: z.string().max(100) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_youtube");
    await (await payg()).ensureBalance(u, data.orgId, "ai_request", 1);
    const { generateText } = await import("ai");
    const { resolveChatModel } = await import("@/lib/ai-gateway.server");
    const resolved = resolveChatModel();
    if (!resolved) throw new Error("AI is not available right now.");
    const r = await generateText({
      model: resolved.model as never,
      system: "From a church service transcript, write: TITLE (max 90 chars), DESCRIPTION (3 short paragraphs), TAGS (comma list, max 12), CHAPTERS (mm:ss Title lines, only if timestamps exist in the text). Use only what was said.",
      prompt: `Working title: ${data.title}\n\n${data.transcript.slice(-30000)}`,
    });
    await (await payg()).charge(u, data.orgId, "ai_request", 1, "Service summary");
    return { text: r.text };
  })()));

/* ------------------------------- Watch page -------------------------------- */

export const getWatchPage = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ orgId: id }).parse(d))
  .handler(async ({ data }) => (await studio()).publicWatch(data.orgId).catch(() => null));

/* --------------------------------- Admin ---------------------------------- */

async function admin(idToken: string) {
  const access = await import("@/lib/admin-access.server");
  const guard = await import("@/lib/learning-guard.server");
  return access.requirePermission(idToken, "pricing.manage", await guard.callerIp());
}

export const adminStudioConfig = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token }).parse(d))
  .handler(async ({ data }) => {
    await admin(data.idToken);
    const s = await studio();
    const org = await import("@/lib/organization.server");
    return { plans: await org.listPlans(true), limits: await s.listLimits(), addons: await s.listAddons() };
  });

export const adminSaveStudioLimits = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, limits: z.object({ planId: id, channels: z.number().int().min(0).max(1000), cameras: z.number().int().min(0).max(1000), streamingHours: z.number().min(0).max(100000), storageMb: z.number().min(0).max(100_000_000), aiMinutes: z.number().min(0).max(1_000_000) }) }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    await (await studio()).saveLimits({ ...data.limits, updatedAt: "" });
    await audit({ uid: who.uid, email: who.email ?? null }, "studio.limits.saved", data.limits.planId, data.limits);
    return { ok: true as const };
  });

export const adminSaveStudioAddon = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, addon: z.object({ id: z.string().max(64), name: z.string().trim().min(2).max(120), kind: z.enum(["storage", "channels", "cameras", "streaming_hours"]), amount: z.number().min(0).max(100_000_000), price: z.number().min(0).max(1_000_000), currency: z.string().trim().min(3).max(3), billingPeriod: z.enum(["one_time", "monthly", "yearly"]), active: z.boolean(), sortOrder: z.number().int().min(0).max(999) }) }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const saved = await (await studio()).saveAddon({ ...data.addon, currency: data.addon.currency.toUpperCase(), updatedAt: "" });
    await audit({ uid: who.uid, email: who.email ?? null }, "studio.addon.saved", saved.id, { name: saved.name, price: saved.price, active: saved.active });
    return saved;
  });

export const adminDeleteStudioAddon = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, addonId: id }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    await (await studio()).deleteAddon(data.addonId);
    await audit({ uid: who.uid, email: who.email ?? null }, "studio.addon.deleted", data.addonId);
    return { ok: true as const };
  });

/* ------------------------ On-air overlay (OBS / TV) ------------------------ */

async function onAirKey(orgId: string): Promise<string> {
  const { adminGetDoc, adminSetDoc } = await import("@/lib/firebase-admin.server");
  const d = await adminGetDoc(`studioOnAir/${orgId}`);
  if (d?.key) return String(d.key);
  const key = crypto.randomUUID().replace(/-/g, "");
  await adminSetDoc(`studioOnAir/${orgId}`, { orgId, key, payload: "", updatedAt: new Date().toISOString() } as never, false);
  return key;
}

export const getDisplayKey = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator", "studio_lower_thirds");
    return { key: await onAirKey(data.orgId) };
  })()));

export const pushOnAir = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: token, orgId: id,
    item: z.object({ title: z.string().max(120), text: z.string().max(1200), kind: z.string().max(30) }).nullable(),
  }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    const access = await (await studio()).requireStudio(u, data.orgId, "operator", "studio_lower_thirds");
    await onAirKey(data.orgId);
    const { adminSetDoc } = await import("@/lib/firebase-admin.server");
    await adminSetDoc(`studioOnAir/${data.orgId}`, {
      payload: data.item ? JSON.stringify({ ...data.item, style: access.ws.lowerThird, at: Date.now() }) : "",
      updatedAt: new Date().toISOString(),
    } as never);
    return { ok: true as const };
  })()));

/** Public, key-protected read for the transparent overlay page. */
export const getOnAir = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ orgId: id, key: z.string().min(16).max(64) }).parse(d))
  .handler(async ({ data }) => {
    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const d = await adminGetDoc(`studioOnAir/${data.orgId}`);
    if (!d || String(d.key) !== data.key) return { ok: false as const, item: null };
    // Heartbeat: tells the Studio (and billing) that the encoder has this page open.
    if (Date.now() - Number(d.lastSeenAt ?? 0) > 15_000) {
      const { adminSetDoc } = await import("@/lib/firebase-admin.server");
      await adminSetDoc(`studioOnAir/${data.orgId}`, { lastSeenAt: Date.now() } as never).catch(() => undefined);
    }
    const p = String(d.payload ?? "");
    return { ok: true as const, item: p ? (JSON.parse(p) as { title: string; text: string; kind: string; style: import("@/lib/studio-schema").LowerThirdStyle; at: number }) : null };
  });

/* ---------------------------- Pay-as-you-go ---------------------------- */

export const setStudioBillingMode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, mode: z.enum(["plan", "payg"]) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    const s = await studio();
    const st = await s.studioState(u, data.orgId);
    if (st.role !== "owner") throw new Error("Only the Organization Owner can change billing.");
    await (await payg()).setMode(data.orgId, data.mode);
    await audit(u, "studio.payg.mode", data.orgId, { mode: data.mode });
    return { ok: true as const };
  })()));

export const createStudioDeposit = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, amount: z.number().positive().max(100_000_000), origin: z.string().url(), currency: z.string().max(3).optional() }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    const st = await (await studio()).studioState(u, data.orgId);
    if (st.role !== "owner") throw new Error("Only the Organization Owner can deposit funds.");
    const origin = new URL(data.origin).origin;
    if (!/^https:\/\/([a-z0-9-]+\.)*(bqsqwadai\.com|lovable\.app)$|^http:\/\/localhost(:\d+)?$/.test(origin)) throw new Error("Unsupported site address.");
    const r = await (await payg()).createDeposit(u, data.orgId, data.amount, origin, data.currency);
    await audit(u, "studio.payg.deposit.started", data.orgId, { amount: data.amount, reference: r.reference });
    return r;
  })()));

export const confirmStudioDeposit = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, reference: z.string().regex(/^BQPAYG-[\w-]+$/) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    await user(data.idToken);
    return (await payg()).fulfilDeposit(data.reference);
  })()));

export const getStudioLedger = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    const st = await (await studio()).studioState(u, data.orgId);
    if (st.role !== "owner") throw new Error("Only the Organization Owner can view billing history.");
    const rows = await (await payg()).listLedger(data.orgId);
    // Test Mode entries are admin-only.
    return { rows: u.isAdmin || u.isSuperAdmin ? rows : rows.filter((r) => r.kind !== "bypass") };
  })()));

export const adminPaygConfig = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token }).parse(d))
  .handler(async ({ data }) => {
    await admin(data.idToken);
    const p = await payg();
    const fb = await import("@/lib/firebase-admin.server");
    const orgs = await fb.adminListDocs("organizations");
    const accounts = await p.listAccounts();
    return {
      settings: await p.getSettings(),
      rates: await p.listRates(),
      orgs: orgs.map((o) => {
        const a = accounts.find((x) => x.orgId === String(o.id));
        return { id: String(o.id), name: String(o.name ?? o.id), planId: String(o.planId ?? ""), mode: a?.mode ?? "plan", balance: a?.balance ?? 0, testMode: a?.testMode ?? false };
      }),
    };
  });

export const adminSavePaygSettings = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, enabled: z.boolean(), currency: z.string().trim().length(3), minDeposit: z.number().min(0).max(100_000_000), depositPresets: z.array(z.number().positive().max(100_000_000)).max(12).default([]) }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const { idToken: _t, ...s } = data;
    await (await payg()).saveSettings({ ...s, currency: s.currency.toUpperCase() });
    await audit({ uid: who.uid, email: who.email ?? null }, "studio.payg.settings.saved", "studioPayg", s);
    return { ok: true as const };
  });

export const adminSavePaygRate = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, meter: z.enum(["streaming_hour", "storage_gb", "ai_request", "verse_lookup", "broadcast"]), unitPrice: z.number().min(0).max(1_000_000), active: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    await (await payg()).saveRate({ meter: data.meter, unitPrice: data.unitPrice, active: data.active });
    await audit({ uid: who.uid, email: who.email ?? null }, "studio.payg.rate.saved", data.meter, { unitPrice: data.unitPrice, active: data.active });
    return { ok: true as const };
  });

export const adminSetPaygTestMode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, on: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    await (await payg()).setTestMode(data.orgId, data.on);
    await audit({ uid: who.uid, email: who.email ?? null }, data.on ? "studio.payg.testmode.enabled" : "studio.payg.testmode.disabled", data.orgId);
    return { ok: true as const };
  });

export const adminOverridePaygBalance = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, op: z.enum(["set", "adjust"]), value: z.number().min(-100_000_000).max(100_000_000), reason: z.string().trim().min(3).max(300) }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const r = await (await payg()).overrideBalance(data.orgId, data.op, data.value, who.uid, data.reason);
    await audit({ uid: who.uid, email: who.email ?? null }, "studio.payg.balance.override", data.orgId, { op: data.op, value: data.value, before: r.before, after: r.after, reason: data.reason });
    return r;
  });

export const adminSetPlanDeactivated = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, planId: id, deactivated: z.boolean(), notice: z.string().max(500) }).parse(d))
  .handler(async ({ data }) => {
    const who = await admin(data.idToken);
    const org = await import("@/lib/organization.server");
    await org.setPlanDeactivated(data.planId, data.deactivated, data.notice.trim());
    await audit({ uid: who.uid, email: who.email ?? null }, data.deactivated ? "organization.plan.deactivated" : "organization.plan.reactivated", data.planId, { notice: data.notice });
    return { ok: true as const };
  });

/* ------------------ Self-connected services + AI Show Runner ------------------ */

type ShowStateT = import("@/lib/studio-schema").ShowState;

async function readShow(orgId: string): Promise<ShowStateT & { outputSeenAt: number }> {
  const fb = await import("@/lib/firebase-admin.server");
  const { blankShow } = await import("@/lib/studio-schema");
  const [d, oa] = await Promise.all([fb.adminGetDoc(`studioShow/${orgId}`), fb.adminGetDoc(`studioOnAir/${orgId}`)]);
  let log: ShowStateT["log"] = [];
  try { log = d?.log ? JSON.parse(String(d.log)) : []; } catch { log = []; }
  const b = blankShow();
  return {
    sessionId: String(d?.sessionId ?? ""), running: d?.running === true, auto: d?.auto !== false, paused: d?.paused === true,
    title: String(d?.title ?? ""), index: Number(d?.index ?? 0), segmentStartedAt: Number(d?.segmentStartedAt ?? 0),
    pausedAt: Number(d?.pausedAt ?? 0), startedAt: Number(d?.startedAt ?? 0), log: log.length ? log : b.log,
    outputSeenAt: Number(oa?.lastSeenAt ?? 0),
  };
}

async function writeShow(orgId: string, patch: Partial<ShowStateT>, addLog?: string) {
  const fb = await import("@/lib/firebase-admin.server");
  const cur = await readShow(orgId);
  const log = addLog ? [{ at: Date.now(), text: addLog.slice(0, 200) }, ...cur.log].slice(0, 80) : cur.log;
  const next = { ...cur, ...patch, log };
  const { outputSeenAt: _o, log: _l, ...rest } = next;
  await fb.adminSetDoc(`studioShow/${orgId}`, { ...rest, orgId, log: JSON.stringify(log), updatedAt: new Date().toISOString() } as never);
  return next;
}

export const getShowState = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer");
    return { show: await readShow(data.orgId), now: Date.now() };
  })()));

export const saveShowState = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: token, orgId: id,
    patch: z.object({ auto: z.boolean().optional(), paused: z.boolean().optional(), index: z.number().int().min(0).max(500).optional(), segmentStartedAt: z.number().optional(), pausedAt: z.number().optional() }),
    log: z.string().max(200).optional(),
  }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator");
    return { show: await writeShow(data.orgId, data.patch, data.log) };
  })()));

/** Checks before a self-connected service: Studio Output open in the encoder, balance, run order, cameras. */
export const selfPreflight = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    const access = await (await studio()).requireStudio(u, data.orgId, "viewer");
    const show = await readShow(data.orgId);
    const items: import("@/lib/studio-schema").PreflightItem[] = [];
    const age = show.outputSeenAt ? Math.round((Date.now() - show.outputSeenAt) / 1000) : null;
    items.push({ id: "output", label: "Studio Output connected", ok: age !== null && age <= 60, detail: age === null ? "Add the Studio Output link to your encoder (OBS / vMix / device) as a browser source." : age <= 60 ? `Your encoder has it open (seen ${age}s ago).` : `Last seen ${Math.round(age / 60)} min ago — open it in your encoder.`, blocking: true });
    items.push({ id: "outputs", label: "Destinations listed", ok: access.ws.outputs.length > 0, detail: access.ws.outputs.length ? access.ws.outputs.map((o) => o.name).join(", ") : "Optional: list where you stream (Facebook, YouTube…) in Outputs.", blocking: false });
    items.push({ id: "program", label: "Run order loaded", ok: access.ws.program.length > 0, detail: access.ws.program.length ? `${access.ws.program.length} segment(s), ${access.ws.program.reduce((t, p) => t + p.minutes, 0)} min` : "Add segments in Program so the AI can run the service.", blocking: false });
    items.push({ id: "cameras", label: "Camera sources listed", ok: access.ws.cameras.length > 0, detail: access.ws.cameras.length ? `${access.ws.cameras.length} source(s)` : "Optional: list cameras in Cameras.", blocking: false });
    const pg = await payg();
    const acct = await pg.getAccount(data.orgId);
    if (acct.mode === "payg") {
      const s = await pg.getSettings();
      const hourly = await pg.quote("streaming_hour", 1);
      const mins = hourly && hourly > 0 ? Math.floor((acct.balance / hourly) * 60) : null;
      const bypass = acct.testMode && (u.isAdmin || u.isSuperAdmin);
      items.push({ id: "balance", label: "Balance", ok: bypass || mins === null || mins >= 5, detail: bypass ? "Admin Test Mode — not charged." : mins === null ? "Streaming is not priced." : `${acct.balance.toFixed(2)} ${s.currency} · about ${mins} min of service`, blocking: !bypass });
    } else items.push({ id: "balance", label: "Plan", ok: true, detail: "Covered by your organization plan.", blocking: false });
    return { items, ready: items.every((i) => i.ok || !i.blocking) };
  })()));

/** Starts (or resumes) a service streamed through the church's own encoder. */
export const startSelfService = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id, title: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator");
    const cur = await readShow(data.orgId);
    if (cur.running && cur.sessionId) return { show: cur, resumed: true };
    if (!cur.outputSeenAt || Date.now() - cur.outputSeenAt > 60_000) throw new Error("Studio Output isn't open in your encoder yet. Add the Studio Output link as a browser source first.");
    const pg = await payg();
    await pg.ensureBalance(u, data.orgId, "streaming_hour", 5 / 60);
    const sid = `self-${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    const fb = await import("@/lib/firebase-admin.server");
    await fb.adminSetDoc(`studioLiveSessions/${data.orgId}__${sid}`, { orgId: data.orgId, broadcastId: sid, source: "self", title: data.title, startedAt: now, lastChargedAt: now, live: true, charged: false, startedBy: u.uid, startedByAdmin: u.isAdmin === true } as never, false);
    const t = Date.now();
    const show = await writeShow(data.orgId, { sessionId: sid, running: true, paused: false, title: data.title, index: 0, segmentStartedAt: t, startedAt: t, pausedAt: 0 }, `Service started: ${data.title}`);
    await audit(u, "studio.self.started", data.orgId, { sid });
    return { show, resumed: false };
  })()));

export const endSelfService = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "operator");
    const cur = await readShow(data.orgId);
    if (cur.sessionId) await chargeLiveElapsed(u, data.orgId, cur.sessionId, true);
    const show = await writeShow(data.orgId, { running: false, paused: false }, "Service ended");
    await audit(u, "studio.self.ended", data.orgId, { sid: cur.sessionId });
    return { show };
  })()));

export const chargeSelfService = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, orgId: id }).parse(d))
  .handler(async ({ data }) => friendly((async () => {
    const u = await user(data.idToken);
    await (await studio()).requireStudio(u, data.orgId, "viewer");
    const cur = await readShow(data.orgId);
    if (!cur.running || !cur.sessionId) return { ended: true, payg: false, balance: 0, currency: "", minutesLeft: null, low: false };
    return chargeLiveElapsed(u, data.orgId, cur.sessionId, false);
  })()));
