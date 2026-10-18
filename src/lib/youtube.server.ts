/**
 * YouTube Live integration (server only).
 * OAuth 2.0 per channel owner; refresh tokens are AES-GCM encrypted at rest and
 * never leave the server. Quota and transient errors are retried with backoff
 * and surfaced to the operator in plain language.
 */
import { adminDeleteDoc, adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import type { BroadcastView, StreamHealth, YouTubeChannelPublic } from "@/lib/studio-schema";

const SCOPES = [
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/youtube.readonly",
];
const API = "https://www.googleapis.com/youtube/v3";

export class YouTubeError extends Error {}

function cfg() {
  const clientId = process.env["YOUTUBE_CLIENT_ID"];
  const clientSecret = process.env["YouTube_client_secret"] ?? process.env["YOUTUBE_CLIENT_SECRET"];
  if (!clientId || !clientSecret) throw new YouTubeError("YouTube is not configured yet. The administrator must add the Google OAuth client.");
  return { clientId, clientSecret };
}

function keyMaterial(): string {
  const k = process.env["STUDIO_TOKEN_KEY"];
  if (!k) throw new YouTubeError("Studio encryption key is missing.");
  return k;
}

const enc = new TextEncoder();
const b64 = (buf: ArrayBuffer | Uint8Array) => Buffer.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).toString("base64url");
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

async function aesKey() {
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(`aes:${keyMaterial()}`));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encrypt(plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(), enc.encode(plain));
  return `${b64(iv)}.${b64(ct)}`;
}
async function decrypt(blob: string) {
  const [iv, ct] = blob.split(".");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(), unb64(ct));
  return new TextDecoder().decode(pt);
}
async function hmac(data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(`state:${keyMaterial()}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/* ------------------------------- OAuth ---------------------------------- */

export async function buildAuthUrl(orgId: string, uid: string, origin: string) {
  const { clientId } = cfg();
  const payload = b64(enc.encode(JSON.stringify({ o: orgId, u: uid, r: origin, e: Date.now() + 10 * 60_000 })));
  const state = `${payload}.${await hmac(payload)}`;
  const p = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}/api/public/youtube/callback`,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function verifyState(state: string): Promise<{ orgId: string; uid: string; origin: string }> {
  const [payload, sig] = state.split(".");
  if (!payload || !sig || (await hmac(payload)) !== sig) throw new YouTubeError("Invalid sign-in state.");
  const data = JSON.parse(new TextDecoder().decode(unb64(payload))) as { o: string; u: string; r: string; e: number };
  if (data.e < Date.now()) throw new YouTubeError("The sign-in link expired. Please try again.");
  return { orgId: data.o, uid: data.u, origin: data.r };
}

export async function completeOAuth(code: string, orgId: string, uid: string, origin: string) {
  const { clientId, clientSecret } = cfg();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: `${origin}/api/public/youtube/callback`, grant_type: "authorization_code" }),
  });
  const tok = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !tok.access_token) throw new YouTubeError(tok.error_description ?? "Google did not return an access token.");
  if (!tok.refresh_token) throw new YouTubeError("Google did not grant offline access. Remove the app from your Google account permissions and connect again.");
  const ch = await raw(tok.access_token, "GET", "/channels?part=snippet&mine=true");
  const item = (ch.items as Array<{ id: string; snippet: { title: string; thumbnails?: { default?: { url: string } } } }> | undefined)?.[0];
  if (!item) throw new YouTubeError("This Google account has no YouTube channel.");
  await adminSetDoc(`studioChannels/${orgId}__youtube`, {
    orgId,
    provider: "youtube",
    channelId: item.id,
    title: item.snippet.title,
    thumbnail: item.snippet.thumbnails?.default?.url ?? "",
    refresh: await encrypt(tok.refresh_token),
    access: await encrypt(tok.access_token),
    accessExpires: Date.now() + (tok.expires_in ?? 3600) * 1000 - 60_000,
    connectedBy: uid,
    connectedAt: new Date().toISOString(),
    error: "",
  } as never, false);
}

export async function channelInfo(orgId: string): Promise<YouTubeChannelPublic> {
  const d = await adminGetDoc(`studioChannels/${orgId}__youtube`);
  if (!d) return { connected: false, channelId: "", title: "", thumbnail: "", connectedAt: "", error: "" };
  return { connected: true, channelId: String(d.channelId ?? ""), title: String(d.title ?? ""), thumbnail: String(d.thumbnail ?? ""), connectedAt: String(d.connectedAt ?? ""), error: String(d.error ?? "") };
}

export async function disconnect(orgId: string) {
  const d = await adminGetDoc(`studioChannels/${orgId}__youtube`);
  if (d?.refresh) {
    const token = await decrypt(String(d.refresh)).catch(() => "");
    if (token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => null);
  }
  await adminDeleteDoc(`studioChannels/${orgId}__youtube`);
}

async function accessToken(orgId: string): Promise<string> {
  const d = await adminGetDoc(`studioChannels/${orgId}__youtube`);
  if (!d) throw new YouTubeError("Connect a YouTube channel first.");
  if (Number(d.accessExpires ?? 0) > Date.now() && d.access) return decrypt(String(d.access));
  const { clientId, clientSecret } = cfg();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: await decrypt(String(d.refresh)), grant_type: "refresh_token" }),
  });
  const tok = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!res.ok || !tok.access_token) {
    await adminSetDoc(`studioChannels/${orgId}__youtube`, { error: "Access was revoked or expired. Reconnect the channel." } as never);
    throw new YouTubeError("YouTube access expired or was revoked. Please reconnect the channel.");
  }
  await adminSetDoc(`studioChannels/${orgId}__youtube`, { access: await encrypt(tok.access_token), accessExpires: Date.now() + (tok.expires_in ?? 3600) * 1000 - 60_000, error: "" } as never);
  return tok.access_token;
}

/* ------------------------------ API calls -------------------------------- */

type J = Record<string, unknown>;

async function raw(token: string, method: string, path: string, body?: unknown, attempt = 0): Promise<J> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return {};
  const json = (await res.json().catch(() => ({}))) as J & { error?: { message?: string; errors?: { reason?: string }[] } };
  if (res.ok) return json;
  const reason = json.error?.errors?.[0]?.reason ?? "";
  if ((res.status >= 500 || reason === "rateLimitExceeded") && attempt < 3) {
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    return raw(token, method, path, body, attempt + 1);
  }
  if (reason === "quotaExceeded") throw new YouTubeError("Today's YouTube API quota is used up. It resets at midnight Pacific time; live streams already running are not affected.");
  if (reason === "liveStreamingNotEnabled") throw new YouTubeError("Live streaming is not enabled on this YouTube channel. Enable it in YouTube Studio (it can take up to 24 hours).");
  if (reason === "invalidTransition" || reason === "redundantTransition") throw new YouTubeError("YouTube can't change to that state yet. Make sure your encoder is sending video and the stream shows as active.");
  throw new YouTubeError(json.error?.message ?? `YouTube request failed (${res.status}).`);
}

async function call(orgId: string, method: string, path: string, body?: unknown) {
  return raw(await accessToken(orgId), method, path, body);
}

type Bc = { id: string; snippet: { title: string; description: string; scheduledStartTime?: string; thumbnails?: { medium?: { url: string } } }; status: { privacyStatus: BroadcastView["privacy"]; lifeCycleStatus: string }; contentDetails?: { boundStreamId?: string } };

function view(b: Bc): BroadcastView {
  return {
    id: b.id,
    title: b.snippet.title,
    description: b.snippet.description,
    privacy: b.status.privacyStatus,
    scheduledStart: b.snippet.scheduledStartTime ?? "",
    lifeCycle: b.status.lifeCycleStatus,
    thumbnail: b.snippet.thumbnails?.medium?.url ?? "",
    boundStreamId: b.contentDetails?.boundStreamId ?? "",
    watchUrl: `https://www.youtube.com/watch?v=${b.id}`,
  };
}

export async function listBroadcasts(orgId: string): Promise<BroadcastView[]> {
  const r = await call(orgId, "GET", "/liveBroadcasts?part=snippet,status,contentDetails&mine=true&maxResults=25&broadcastType=all");
  return ((r.items as Bc[]) ?? []).map(view);
}

export async function createBroadcast(orgId: string, input: { title: string; description: string; privacy: BroadcastView["privacy"]; scheduledStart: string; latency: "normal" | "low" | "ultraLow"; autoStart: boolean; autoStop: boolean; dvr: boolean }) {
  const b = (await call(orgId, "POST", "/liveBroadcasts?part=snippet,status,contentDetails", {
    snippet: { title: input.title, description: input.description, scheduledStartTime: input.scheduledStart },
    status: { privacyStatus: input.privacy, selfDeclaredMadeForKids: false },
    contentDetails: { enableAutoStart: input.autoStart, enableAutoStop: input.autoStop, enableDvr: input.dvr, latencyPreference: input.latency, monitorStream: { enableMonitorStream: true, broadcastStreamDelayMs: 0 } },
  })) as unknown as Bc;
  const s = (await call(orgId, "POST", "/liveStreams?part=snippet,cdn,contentDetails,status", {
    snippet: { title: `${input.title} — stream` },
    cdn: { ingestionType: "rtmp", resolution: "variable", frameRate: "variable" },
    contentDetails: { isReusable: true },
  })) as { id: string };
  const bound = (await call(orgId, "POST", `/liveBroadcasts/bind?part=snippet,status,contentDetails&id=${b.id}&streamId=${s.id}`)) as unknown as Bc;
  return view(bound);
}

export async function updateBroadcast(orgId: string, id: string, input: { title: string; description: string; privacy: BroadcastView["privacy"]; scheduledStart: string }) {
  const b = (await call(orgId, "PUT", "/liveBroadcasts?part=snippet,status", {
    id,
    snippet: { title: input.title, description: input.description, scheduledStartTime: input.scheduledStart },
    status: { privacyStatus: input.privacy },
  })) as unknown as Bc;
  return view({ ...b, contentDetails: undefined });
}

export async function deleteBroadcast(orgId: string, id: string) {
  await call(orgId, "DELETE", `/liveBroadcasts?id=${id}`);
}

/** Actual YouTube state of a broadcast — used so billing never outlives the real stream. */
export async function broadcastLifecycle(orgId: string, id: string): Promise<{ found: boolean; lifeCycle: string; actualEndTime: string | null }> {
  const r = await call(orgId, "GET", `/liveBroadcasts?part=snippet,status&id=${id}`);
  const b = (r.items as Array<{ snippet?: { actualEndTime?: string }; status?: { lifeCycleStatus?: string } }> | undefined)?.[0];
  if (!b) return { found: false, lifeCycle: "deleted", actualEndTime: null };
  return { found: true, lifeCycle: String(b.status?.lifeCycleStatus ?? ""), actualEndTime: b.snippet?.actualEndTime ?? null };
}

export async function transition(orgId: string, id: string, status: "testing" | "live" | "complete") {
  const b = (await call(orgId, "POST", `/liveBroadcasts/transition?part=snippet,status,contentDetails&id=${id}&broadcastStatus=${status}`)) as unknown as Bc;
  return view(b);
}

export async function setThumbnail(orgId: string, videoId: string, dataUrl: string) {
  const m = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(dataUrl);
  if (!m) throw new YouTubeError("Thumbnail must be a JPEG or PNG image.");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > 2 * 1024 * 1024) throw new YouTubeError("Thumbnail must be 2 MB or smaller.");
  const res = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(orgId)}`, "Content-Type": m[1] },
    body: bytes,
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new YouTubeError(j.error?.message ?? "YouTube rejected the thumbnail (custom thumbnails need a verified channel).");
  }
}

export async function health(orgId: string, broadcastId: string, streamId: string): Promise<StreamHealth> {
  const [s, v] = await Promise.all([
    call(orgId, "GET", `/liveStreams?part=status,cdn&id=${streamId}`),
    call(orgId, "GET", `/videos?part=liveStreamingDetails&id=${broadcastId}`),
  ]);
  const st = (s.items as Array<{ id: string; status: { streamStatus: string; healthStatus?: { status: string; configurationIssues?: { severity: string; reason: string; description: string }[] } }; cdn: { resolution: string; frameRate: string; ingestionInfo: { ingestionAddress: string; streamName: string } } }>)?.[0];
  const lv = (v.items as Array<{ liveStreamingDetails?: { concurrentViewers?: string } }>)?.[0];
  if (!st) throw new YouTubeError("The stream bound to this broadcast no longer exists.");
  return {
    streamId: st.id,
    status: st.status.streamStatus,
    health: st.status.healthStatus?.status ?? "noData",
    issues: st.status.healthStatus?.configurationIssues ?? [],
    ingestAddress: st.cdn.ingestionInfo.ingestionAddress,
    streamName: st.cdn.ingestionInfo.streamName,
    resolution: st.cdn.resolution,
    frameRate: st.cdn.frameRate,
    concurrentViewers: lv?.liveStreamingDetails?.concurrentViewers ? Number(lv.liveStreamingDetails.concurrentViewers) : null,
  };
}

export async function liveVideoIdForWatch(orgId: string): Promise<string | null> {
  const list = await listBroadcasts(orgId).catch(() => [] as BroadcastView[]);
  return (list.find((b) => b.lifeCycle === "live") ?? list.find((b) => b.lifeCycle === "ready" || b.lifeCycle === "created" || b.lifeCycle === "testing"))?.id ?? null;
}
