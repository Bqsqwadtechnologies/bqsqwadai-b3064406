/**
 * BQ Sqwad AI — HeyGen video provider (server only).
 *
 * The HeyGen API key never leaves this module: it is read from the server
 * environment inside each call, sent only as the `X-Api-Key` header, and never
 * logged, returned or echoed back to the browser.
 *
 * Endpoints used (HeyGen v3):
 *   POST /v3/videos              — avatar / cinematic renders
 *   GET  /v3/videos/{id}         — status, duration, download URL
 *   POST /v3/video-agents        — prompt-to-video agent sessions
 *   GET  /v3/video-agents/{id}   — agent session status
 *   GET  /v3/avatars/looks       — selectable avatar looks + engine support
 *   GET  /v3/voices              — selectable voices
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  DEFAULT_HEYGEN_TYPES,
  HEYGEN_QUALITIES,
  estimateScriptSeconds,
  wordsForSeconds,
  type HeygenAspect,
  type HeygenQuality,
  type HeygenVideoType,
  type HeygenVideoTypeId,
} from "@/lib/heygen-catalog";

const API = "https://api.heygen.com";

/* -------------------------------------------------------------------------- */
/* Credentials                                                                */
/* -------------------------------------------------------------------------- */

function apiKey(): string {
  const key = process.env["HEYGEN_API_KEY"] ?? process.env["Heygenapi"] ?? "";
  return key.trim();
}

export function heygenConfigured(): boolean {
  return apiKey().length > 10;
}

function requireKey(): string {
  const key = apiKey();
  if (key.length <= 10) {
    throw new Error("Video generation is temporarily unavailable. Please try again later or contact support.");
  }
  return key;
}

/* -------------------------------------------------------------------------- */
/* Transport                                                                  */
/* -------------------------------------------------------------------------- */

type ApiError = { code?: string; message?: string; param?: string | null };

function friendlyError(status: number, error: ApiError | null): string {
  const detail = (error?.message ?? "").slice(0, 240);
  if (status === 401 || status === 403) {
    return "The video studio could not connect to the video service. Support has been notified.";
  }
  if (status === 429) return "The video studio is busy right now. Please try again in a minute.";
  if (status === 400) return detail || "That video request was rejected. Please adjust it and retry.";
  if (status >= 500) return "The video service is temporarily unavailable. Please try again shortly.";
  return detail || `The video service returned an unexpected error (${status}).`;
}

async function heygenFetch<T>(
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "X-Api-Key": requireKey(),
    accept: "application/json",
  };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;

  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers,
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

  const text = await res.text().catch(() => "");
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const error = (parsed as { error?: ApiError } | null)?.error ?? null;
    // Log the provider detail server-side only — never the key, never to the client.
    console.error(`[heygen] ${init.method ?? "GET"} ${path} -> ${res.status} ${text.slice(0, 300)}`);
    throw new Error(friendlyError(res.status, error));
  }
  return ((parsed as { data?: T } | null)?.data ?? (parsed as T)) as T;
}

/* -------------------------------------------------------------------------- */
/* Admin-editable settings (`config/heygenVideo`)                             */
/* -------------------------------------------------------------------------- */

export type HeygenSettings = {
  rates: Record<HeygenQuality, number>;
  types: HeygenVideoType[];
  /** Global kill switch for the whole HeyGen surface. */
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
};

const TTL = 5000;
let cache: { value: HeygenSettings; at: number } | null = null;

async function sharedVideoRates(): Promise<Record<HeygenQuality, number>> {
  let perSecond = 0;
  try {
    const { listGenerationRules } = await import("@/lib/token-pricing.server");
    const rule = (await listGenerationRules()).find(row =>
      row.operation === "video.generate" && row.status === "active" && (!row.model || row.model === "*")
    );
    if (rule?.unit === "second") perSecond = Math.max(0, Number(rule.creditsPerUnit || 0));
    else if (rule?.unit === "minute") perSecond = Math.max(0, Number(rule.creditsPerUnit || 0)) / 60;
  } catch { perSecond = 0; }
  return Object.fromEntries(HEYGEN_QUALITIES.map(tier => [tier, perSecond])) as Record<HeygenQuality, number>;
}

async function stripLegacyHeygenPricingOnce(): Promise<void> {
  const markerPath = "adminAdvancedOptions/bq_heygen_cost_cleanup_v1";
  const marker = await adminGetDoc(markerPath).catch(() => null);
  if (marker?.applied === true) return;
  const config = await adminGetDoc("config/heygenVideo").catch(() => null);
  if (config?.json && typeof config.json === "string") {
    let parsed: Record<string, unknown> = {};
    try { parsed = JSON.parse(config.json); } catch {}
    const safeTypes = (Array.isArray(parsed.types) ? parsed.types : []).map((item: any) => ({
      id: String(item?.id || ""),
      ...(typeof item?.active === "boolean" ? { active: item.active } : {}),
      ...(Number.isFinite(Number(item?.maxSeconds)) ? { maxSeconds: Number(item.maxSeconds) } : {}),
      ...(item?.entitlement === null || typeof item?.entitlement === "string" ? { entitlement: item.entitlement } : {})
    })).filter((item: any) => item.id);
    await adminSetDoc("config/heygenVideo", {
      json: JSON.stringify({ types: safeTypes, enabled: parsed.enabled !== false }),
      updatedAt: config.updatedAt || new Date().toISOString(),
      updatedBy: config.updatedBy || "pricing-cleanup"
    } as never, false);
  }
  const { adminQuery } = await import("@/lib/firebase-admin.server");
  const rows = await adminQuery({ from: [{ collectionId: "heygenCosts" }], limit: 500 }).catch(() => []);
  for (const row of rows) {
    if (!Object.prototype.hasOwnProperty.call(row, "providerUsd")) continue;
    const clean = { ...row };
    delete (clean as Record<string, unknown>).providerUsd;
    const id = String(row.id || "");
    if (id) await adminSetDoc("heygenCosts/" + id, clean as never, false);
  }
  await adminSetDoc(markerPath, { applied: true, version: 1, updatedAt: new Date().toISOString() } as never, false);
}

function mergeType(base: HeygenVideoType, patch: Partial<HeygenVideoType>): HeygenVideoType {
  const seconds = Number(patch.maxSeconds);
  return {
    ...base,
    active: typeof patch.active === "boolean" ? patch.active : base.active,
    maxSeconds:
      Number.isFinite(seconds) && seconds >= 4 && seconds <= base.maxSeconds
        ? Math.round(seconds)
        : base.maxSeconds,
    entitlement:
      patch.entitlement === null
        ? null
        : typeof patch.entitlement === "string"
          ? patch.entitlement.trim().slice(0, 60) || null
          : base.entitlement,
  };
}

export async function getHeygenSettings(force = false): Promise<HeygenSettings> {
  await stripLegacyHeygenPricingOnce();
  if (!force && cache && Date.now() - cache.at < TTL) return cache.value;
  let value: HeygenSettings = {
    rates: await sharedVideoRates(),
    types: DEFAULT_HEYGEN_TYPES,
    enabled: true,
    updatedAt: null,
    updatedBy: null,
  };
  try {
    const doc = await adminGetDoc("config/heygenVideo");
    if (doc?.json && typeof doc.json === "string") {
      const parsed = JSON.parse(doc.json) as {
        types?: Array<Partial<HeygenVideoType>>;
        enabled?: boolean;
      };
      value = {
        rates: await sharedVideoRates(),
        types: DEFAULT_HEYGEN_TYPES.map((base) => {
          const patch = Array.isArray(parsed.types)
            ? parsed.types.find((t) => t?.id === base.id)
            : undefined;
          return patch ? mergeType(base, patch) : base;
        }),
        enabled: parsed.enabled !== false,
        updatedAt: doc.updatedAt ? String(doc.updatedAt) : null,
        updatedBy: doc.updatedBy ? String(doc.updatedBy) : null,
      };
    }
  } catch (error) {
    console.error("getHeygenSettings failed", error);
  }
  cache = { value, at: Date.now() };
  return value;
}

export async function saveHeygenSettings(
  patch: { types?: Array<Partial<HeygenVideoType>>; enabled?: boolean },
  actor: { uid: string; email?: string | null },
): Promise<HeygenSettings> {
  const current = await getHeygenSettings(true);
  const next: HeygenSettings = {
    rates: await sharedVideoRates(),
    types: current.types.map((type) => {
      const update = patch.types?.find((t) => t?.id === type.id);
      return update ? mergeType(type, update) : type;
    }),
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.email ?? actor.uid,
  };
  await adminSetDoc("config/heygenVideo", {
    json: JSON.stringify({ types: next.types, enabled: next.enabled }),
    updatedAt: next.updatedAt,
    updatedBy: next.updatedBy,
  });
  cache = { value: next, at: Date.now() };
  const { logAudit } = await import("@/lib/audit.server");
  await logAudit({
    actorUid: actor.uid,
    actorEmail: actor.email ?? null,
    action: "admin.heygen_pricing_update",
    target: "config/heygenVideo",
    metadata: { rates: next.rates, enabled: next.enabled },
  });
  return next;
}

export function findHeygenType(settings: HeygenSettings, id: string): HeygenVideoType | undefined {
  return settings.types.find((t) => t.id === id);
}

/* -------------------------------------------------------------------------- */
/* Catalogue (avatars + voices) — cached, public metadata only                */
/* -------------------------------------------------------------------------- */

export type HeygenAvatar = {
  id: string;
  name: string;
  gender: string;
  previewImage: string;
  orientation: "landscape" | "portrait" | null;
  engines: string[];
  /** Provider default voice for this look, used when the user picks none. */
  defaultVoiceId: string | null;
};

export type HeygenVoice = {
  id: string;
  name: string;
  language: string;
  gender: string;
};

let catalogCache: { avatars: HeygenAvatar[]; voices: HeygenVoice[]; at: number } | null = null;
const CATALOG_TTL = 10 * 60_000;

export async function getHeygenCatalog(): Promise<{ avatars: HeygenAvatar[]; voices: HeygenVoice[] }> {
  if (catalogCache && Date.now() - catalogCache.at < CATALOG_TTL) {
    return { avatars: catalogCache.avatars, voices: catalogCache.voices };
  }
  
  // HeyGen v3 API max limit is 50.
  const [looks, voices] = await Promise.all([
    heygenFetch<Array<Record<string, unknown>>>("/v3/avatars/looks?limit=50").catch(() => []),
    heygenFetch<Array<Record<string, unknown>>>("/v3/voices?limit=50").catch(() => []),
  ]);
  const avatars: HeygenAvatar[] = (Array.isArray(looks) ? looks : [])
    .filter((l) => String(l.status ?? "completed") === "completed" && typeof l.id === "string")
    .map((l) => ({
      id: String(l.id),
      name: String(l.name ?? "Avatar"),
      gender: String(l.gender ?? ""),
      previewImage: String(l.preview_image_url ?? ""),
      orientation:
        l.preferred_orientation === "portrait"
          ? ("portrait" as const)
          : l.preferred_orientation === "landscape"
            ? ("landscape" as const)
            : null,
      engines: Array.isArray(l.supported_api_engines) ? l.supported_api_engines.map(String) : [],
      defaultVoiceId:
        typeof l.default_voice_id === "string" && l.default_voice_id.length > 4
          ? l.default_voice_id
          : null,
    }));
  const voiceList: HeygenVoice[] = (Array.isArray(voices) ? voices : [])
    .filter((v) => typeof v.voice_id === "string")
    .map((v) => ({
      id: String(v.voice_id),
      name: String(v.name ?? "Voice").trim(),
      language: String(v.language ?? ""),
      gender: String(v.gender ?? ""),
    }));
  catalogCache = { avatars, voices: voiceList, at: Date.now() };
  return { avatars, voices: voiceList };
}

/* -------------------------------------------------------------------------- */
/* Render jobs                                                                */
/* -------------------------------------------------------------------------- */

/** Provider reference: `video:<id>` for renders, `agent:<session>` for agents. */
export type HeygenRef = string;

/**
 * Script renders require an audio source: `script` + `voice_id`. Resolve the
 * best voice we can (explicit choice → the look's default → first catalogue
 * voice) so a user who never touches the voice picker still gets a render.
 */
async function resolveVoiceId(avatarId: string | undefined, voiceId: string | null): Promise<string> {
  if (voiceId && voiceId.length > 4) return voiceId;
  const catalog = await getHeygenCatalog().catch(() => ({ avatars: [], voices: [] }));
  const look = avatarId ? catalog.avatars.find((a) => a.id === avatarId) : undefined;
  const fallback = look?.defaultVoiceId ?? catalog.voices[0]?.id ?? null;
  if (!fallback) {
    throw new Error("No presenter voice is available right now. Please try again shortly.");
  }
  return fallback;
}

export async function startHeygenRender(input: {
  type: HeygenVideoType;
  resolution: "720p" | "1080p" | "4k";
  aspect: HeygenAspect;
  /** Spoken script (script mode) or scene/agent prompt. */
  text: string;
  avatarIds: string[];
  voiceId: string | null;
  seconds: number;
  idempotencyKey: string;
  title: string;
  /** Multi-scene renders: one entry per scene, assembled into one video. */
  scenes?: Array<{ script: string; avatarId?: string | null; voiceId?: string | null }>;
  /** Public callback the provider notifies when the render finishes. */
  callbackUrl?: string | null;
}): Promise<HeygenRef> {
  if (input.type.mode === "agent") {
    // The agent honours a duration only when it is stated in the prompt.
    const wanted = Math.max(4, Math.round(input.seconds));
    const prompt = `Create a ${wanted}-second video (the finished video must run about ${wanted} seconds).\n\n${input.text}`;
    const session = await heygenFetch<{ session_id: string }>("/v3/video-agents", {
      method: "POST",
      idempotencyKey: input.idempotencyKey,
      body: {
        prompt: prompt.slice(0, 8000),
        mode: "generate",
        ...(input.avatarIds[0] ? { avatar_id: input.avatarIds[0] } : {}),
        ...(input.voiceId ? { voice_id: input.voiceId } : {}),
        orientation: input.aspect === "9:16" ? "portrait" : "landscape",
      },
    });
    if (!session?.session_id) throw new Error("The video agent could not be started. Please retry.");
    return `agent:${session.session_id}`;
  }

  if (input.type.mode === "scenes") {
    return startHeygenSceneRender(input);
  }

  const body: Record<string, unknown> =
    input.type.mode === "prompt"
      ? {
          type: "cinematic_avatar",
          prompt: input.text,
          avatar_id: input.avatarIds.slice(0, 3),
          aspect_ratio: input.aspect === "auto" ? "16:9" : input.aspect,
          resolution: input.resolution === "4k" ? "1080p" : input.resolution,
          duration: Math.min(15, Math.max(4, Math.round(input.seconds))),
          title: input.title.slice(0, 100),
        }
      : {
          type: "avatar",
          avatar_id: input.avatarIds[0],
          // Duration comes from the spoken audio, so a short script can never
          // produce the requested length — grow it to fit before rendering.
          script: await fitScriptToSeconds(input.text, input.seconds),
          voice_id: await resolveVoiceId(input.avatarIds[0], input.voiceId),
          ...(input.type.engine ? { engine: { type: input.type.engine } } : {}),
          resolution: input.resolution,
          aspect_ratio: input.aspect,
          title: input.title.slice(0, 100),
          ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
        };

  const created = await heygenFetch<{ video_id: string }>("/v3/videos", {
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body,
  });
  if (!created?.video_id) throw new Error("The render could not be started. Please retry.");
  return `video:${created.video_id}`;
}

/**
 * Multi-scene render: every scene is an avatar scene with its own script, look
 * and voice, and the provider assembles them into ONE finished video.
 */
async function startHeygenSceneRender(input: {
  type: HeygenVideoType;
  resolution: "720p" | "1080p" | "4k";
  aspect: HeygenAspect;
  text: string;
  avatarIds: string[];
  voiceId: string | null;
  seconds: number;
  idempotencyKey: string;
  title: string;
  scenes?: Array<{ script: string; avatarId?: string | null; voiceId?: string | null }>;
  callbackUrl?: string | null;
}): Promise<HeygenRef> {
  const raw = (input.scenes ?? []).filter((s) => s.script.trim().length > 1);
  const list = raw.length > 0 ? raw : [{ script: input.text }];
  const fallbackAvatar = input.avatarIds[0] ?? (await defaultPresenterId());
  const perScene = Math.max(3, Math.round(input.seconds / list.length));

  const scenes = [] as Array<Record<string, unknown>>;
  for (const scene of list.slice(0, 8)) {
    const avatarId = (scene.avatarId ?? "").trim() || fallbackAvatar;
    scenes.push({
      type: "avatar_video",
      input: {
        type: "avatar",
        avatar_id: avatarId,
        script: await fitScriptToSeconds(scene.script, perScene),
        voice_id: await resolveVoiceId(avatarId, scene.voiceId ?? input.voiceId ?? null),
      },
    });
  }

  const created = await heygenFetch<{ video_id: string }>("/v3/videos", {
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body: {
      type: "studio",
      title: input.title.slice(0, 100),
      aspect_ratio: input.aspect === "auto" ? "16:9" : input.aspect,
      resolution: input.resolution,
      scenes,
      ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
    },
  });
  if (!created?.video_id) throw new Error("The render could not be started. Please retry.");
  return `video:${created.video_id}`;
}

export type HeygenStatus =
  | { status: "pending"; phase: string; progress: number }
  | { status: "failed"; message: string }
  | { status: "ready"; url: string; seconds: number; thumbnail: string | null };

export async function getHeygenStatus(ref: HeygenRef): Promise<HeygenStatus> {
  if (ref.startsWith("agent:")) {
    const session = await heygenFetch<{
      status?: string;
      progress?: number;
      video_id?: string | null;
      error?: { message?: string } | null;
    }>(`/v3/video-agents/${encodeURIComponent(ref.slice(6))}`);
    if (session.status === "failed") {
      return { status: "failed", message: session.error?.message || "The video agent could not finish this render. Ensure your prompt is clear and you have enough credits." };
    }
    const reported = Number(session.progress);
    const hasReal = Number.isFinite(reported) && reported > 0;
    if (session.video_id) {
      const video = await videoStatus(session.video_id);
      // Finished or failed renders are authoritative. While the render is still
      // running, prefer the agent's own real progress figure when it reports one.
      if (video.status !== "pending") return video;
      if (hasReal) {
        return {
          status: "pending",
          phase: session.status === "thinking" ? "Preparing" : "Generating",
          progress: Math.min(99, Math.round(reported)),
        };
      }
      return video;
    }
    return {
      status: "pending",
      phase: session.status === "thinking" ? "Preparing" : "Generating",
      progress: hasReal ? Math.min(99, Math.round(reported)) : session.status === "thinking" ? 5 : 15,
    };

  }
  return videoStatus(ref.slice(6));
}

async function videoStatus(videoId: string): Promise<HeygenStatus> {
  const video = await heygenFetch<{
    status?: string;
    video_url?: string | null;
    duration?: number | null;
    thumbnail_url?: string | null;
    failure_message?: string | null;
    failure_code?: string | null;
    error?: { message?: string; code?: string } | null;
  }>(`/v3/videos/${encodeURIComponent(videoId)}`);
  const state = String(video.status ?? "").toLowerCase();
  if (state === "failed" || state === "error") {
    return {
      status: "failed",
      message:
        video.failure_message ||
        video.error?.message ||
        (video.failure_code
          ? `The video could not be finished (${video.failure_code}). Please try again.`
          : "The video could not be finished. Please try again."),
    };
  }
  if (state === "cancelled" || state === "canceled") {
    return { status: "failed", message: "This render was cancelled before it finished." };
  }
  if (state === "expired") {
    return { status: "failed", message: "This render expired before it could be collected." };
  }
  if (state === "completed" && video.video_url) {
    return {
      status: "ready",
      url: String(video.video_url),
      seconds: Math.max(1, Number(video.duration ?? 0)),
      thumbnail: video.thumbnail_url ? String(video.thumbnail_url) : null,
    };
  }
  const phase =
    state === "processing"
      ? { phase: "Rendering", progress: 65 }
      : state === "waiting" || state === "pending"
        ? { phase: "Queued", progress: 25 }
        : state === "completed"
          ? { phase: "Finalising", progress: 90 }
          : { phase: "Queued", progress: 20 };
  return { status: "pending", ...phase };
}

/** Download the finished MP4 (presigned provider URL, short-lived). */
export async function downloadHeygenVideo(url: string): Promise<Uint8Array> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("The finished video link was rejected.");
  const res = await fetch(url);
  if (!res.ok) throw new Error("The finished video could not be downloaded. Please try again.");
  return new Uint8Array(await res.arrayBuffer());
}

/* -------------------------------------------------------------------------- */
/* Completion callbacks                                                       */
/* -------------------------------------------------------------------------- */

function callbackBase(): string {
  const base = (process.env["PUBLIC_SITE_URL"] ?? "https://bqsqwadai.com").trim();
  return base.replace(/\/+$/, "");
}

async function callbackSignature(uid: string, jobId: string): Promise<string | null> {
  const secret = (process.env["HEYGEN_CALLBACK_SECRET"] ?? "").trim();
  if (secret.length < 16) return null;
  const { createHmac } = await import("crypto");
  return createHmac("sha256", secret).update(`${uid}:${jobId}`).digest("hex");
}

/**
 * Public URL the provider calls when a render finishes. It carries only the job
 * coordinates plus an HMAC, so a caller who has not seen our secret can never
 * settle somebody else's job.
 */
export async function heygenCallbackUrl(uid: string, jobId: string): Promise<string | null> {
  const sig = await callbackSignature(uid, jobId);
  if (!sig) return null;
  const url = new URL(`${callbackBase()}/api/public/heygen-webhook`);
  url.searchParams.set("uid", uid);
  url.searchParams.set("job", jobId);
  url.searchParams.set("sig", sig);
  return url.toString();
}

/** Timing-safe check of a callback signature. */
export async function verifyHeygenCallback(
  uid: string,
  jobId: string,
  sig: string,
): Promise<boolean> {
  const expected = await callbackSignature(uid, jobId);
  if (!expected || expected.length !== sig.length) return false;
  const { timingSafeEqual } = await import("crypto");
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Presenter-first generation (works with no script, and from a photo)        */
/* -------------------------------------------------------------------------- */

/**
 * Upload a user photo and turn it into a speaking presenter. The returned id is
 * accepted by `POST /v3/videos` wherever an avatar id is expected, so a plain
 * photo becomes a full presenter render with no extra setup.
 */
export async function uploadPresenterPhoto(
  bytes: Uint8Array,
  contentType: string,
): Promise<string> {
  const type = /^image\/(jpeg|jpg|png)$/i.test(contentType) ? contentType : "image/jpeg";
  const res = await fetch("https://upload.heygen.com/v1/talking_photo", {
    method: "POST",
    headers: { "X-Api-Key": requireKey(), "content-type": type },
    body: bytes as unknown as BodyInit,
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    console.error(`[heygen] photo upload -> ${res.status} ${text.slice(0, 200)}`);
    throw new Error("That photo could not be prepared for video. Try a clear head-and-shoulders photo.");
  }
  let id = "";
  try {
    id = String(
      (JSON.parse(text) as { data?: { talking_photo_id?: string } }).data?.talking_photo_id ?? "",
    );
  } catch {
    id = "";
  }
  if (!id) throw new Error("That photo could not be prepared for video. Please try another photo.");
  return id;
}

/** A presenter look that can actually be rendered by the script engines. */
async function defaultPresenterId(): Promise<string> {
  const { avatars } = await getHeygenCatalog();
  const look =
    avatars.find((a) => a.engines.includes("avatar_iii")) ?? avatars[0] ?? null;
  if (!look) throw new Error("No presenter is available right now. Please try again shortly.");
  return look.id;
}

/** Roughly the number of spoken words that fit the requested duration. */
function wordBudget(seconds: number): number {
  return Math.max(12, Math.min(900, Math.round(Math.max(4, seconds) * 2.8)));
}

/**
 * Provider duration is decided by the spoken audio, so a 6-word script can never
 * become a 10-second video. Grow a short script until its spoken length matches
 * the requested duration; a script that is already long enough is used verbatim.
 */
export async function fitScriptToSeconds(script: string, seconds: number): Promise<string> {
  const text = script.trim();
  const target = Math.max(3, Math.round(Number(seconds) || 0));
  if (!target || !text) return text;
  const spoken = estimateScriptSeconds(text);
  if (spoken >= target * 0.9) return text;

  const words = wordsForSeconds(target);
  try {
    const { runAssistant } = await import("@/lib/assistant.server");
    const { text: written } = await runAssistant({
      feature: "video-script-fit",
      analytics: false,
      system:
        "You expand short video scripts to a target spoken length. Keep every idea, name, product and line of dialogue from the original, keep the same language and tone, and add only natural connecting sentences. Output ONLY the words to be spoken — no headings, directions, markdown or quotes.",
      prompt: `Rewrite this so it takes about ${target} seconds to say aloud (roughly ${words} words, never fewer than ${Math.round(words * 0.85)}):\n\n${text.slice(0, 8000)}`,
    });
    const clean = written.replace(/[*_#`>]/g, "").trim();
    if (estimateScriptSeconds(clean) >= spoken) {
      return clean.split(/\s+/).slice(0, Math.round(words * 1.15)).join(" ");
    }
  } catch (error) {
    console.error("[heygen] script length fit failed, using the original script", error);
  }
  return text;
}

/**
 * Turn any prompt into a spoken script. A prompt that is already a script is
 * used as-is; a scene brief ("a drone shot over the savannah") is written into
 * something a presenter can say about it, so a scriptless request still renders.
 */
async function scriptFromPrompt(prompt: string, seconds: number): Promise<string> {
  const words = wordBudget(seconds);
  const trimmed = prompt.trim();
  try {
    const { runAssistant } = await import("@/lib/assistant.server");
    const { text } = await runAssistant({
      feature: "video-presenter-script",
      analytics: false,
      system:
        "You write short spoken scripts for a video presenter. Output ONLY the words to be spoken — no scene directions, no headings, no stage notes, no markdown, no quotes.",
      prompt: `Write a natural spoken script of at most ${words} words for this video request:\n\n${trimmed.slice(0, 8000)}`,
    });
    const clean = text.replace(/[*_#`>]/g, "").trim();
    if (clean.length > 10) return clean.split(/\s+/).slice(0, words).join(" ");
  } catch (error) {
    console.error("[heygen] script synthesis failed, using the prompt directly", error);
  }
  return trimmed.split(/\s+/).slice(0, words).join(" ");
}

/**
 * Start a presenter render from a prompt (and optionally a photo). This is the
 * path used when every video must be produced by a presenter avatar, including
 * requests that carry no script at all.
 */
export async function startPresenterVideo(input: {
  prompt: string;
  seconds: number;
  resolution: "720p" | "1080p" | "4k";
  aspect: HeygenAspect;
  photo?: { bytes: Uint8Array; contentType: string } | undefined;
  voiceId?: string | null;
  title?: string;
  idempotencyKey?: string;
}): Promise<HeygenRef> {
  const script = await scriptFromPrompt(input.prompt, input.seconds);
  const avatarId = input.photo
    ? await uploadPresenterPhoto(input.photo.bytes, input.photo.contentType)
    : await defaultPresenterId();
  const title = (input.title ?? input.prompt).slice(0, 100);
  try {
    const created = await heygenFetch<{ video_id: string }>("/v3/videos", {
      method: "POST",
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      body: {
        type: "avatar",
        avatar_id: avatarId,
        script,
        voice_id: await resolveVoiceId(input.photo ? undefined : avatarId, input.voiceId ?? null),
        engine: { type: "avatar_iii" },
        resolution: input.resolution,
        aspect_ratio: input.aspect,
        title,
      },
    });
    if (!created?.video_id) throw new Error("The render could not be started. Please retry.");
    return `video:${created.video_id}`;
  } catch (error) {
    // A photo render is the user's explicit choice — never silently swap it for
    // a stock presenter. A stock render may still fall back to the agent.
    if (input.photo) throw error;
    console.error("[heygen] presenter render failed, using the video agent", error);
    const session = await heygenFetch<{ session_id: string }>("/v3/video-agents", {
      method: "POST",
      body: {
        prompt: input.prompt.slice(0, 8000),
        mode: "generate",
        orientation: input.aspect === "9:16" ? "portrait" : "landscape",
      },
    });
    if (!session?.session_id) throw error;
    return `agent:${session.session_id}`;
  }
}

/**
 * Scene render (text-to-video): the user's own prompt is sent, verbatim, to the
 * provider's prompt-to-video agent, which produces real footage instead of a
 * talking presenter. Only the requested duration and orientation are added.
 * Falls back to the presenter engine when the agent cannot be started.
 */
export async function startSceneVideo(input: {
  prompt: string;
  seconds: number;
  resolution: "720p" | "1080p" | "4k";
  aspect: HeygenAspect;
  photo?: { bytes: Uint8Array; contentType: string } | undefined;
  title?: string;
  idempotencyKey?: string;
}): Promise<HeygenRef> {
  const wanted = Math.max(4, Math.round(input.seconds));
  const prompt =
    `Create a ${wanted}-second video (the finished video must run about ${wanted} seconds).\n\n` +
    input.prompt.trim().slice(0, 8000);
  try {
    const session = await heygenFetch<{ session_id: string }>("/v3/video-agents", {
      method: "POST",
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      body: {
        prompt,
        mode: "generate",
        orientation: input.aspect === "9:16" ? "portrait" : "landscape",
      },
    });
    if (!session?.session_id) throw new Error("The video could not be started. Please retry.");
    return `agent:${session.session_id}`;
  } catch (error) {
    console.error("[heygen] scene render could not start, using the presenter engine", error);
    return startPresenterVideo({
      prompt: input.prompt,
      seconds: input.seconds,
      resolution: input.resolution,
      aspect: input.aspect,
      ...(input.photo ? { photo: input.photo } : {}),
      ...(input.title ? { title: input.title } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: `${input.idempotencyKey}-presenter` } : {}),
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Job records                                                                */
/* -------------------------------------------------------------------------- */

export type HeygenJob = {
  id: string;
  ref: HeygenRef;
  typeId: HeygenVideoTypeId;
  typeLabel: string;
  quality: HeygenQuality;
  aspect: HeygenAspect;
  /** Credits actually reserved up front (estimate). */
  reserved: number;
  /** Credits deducted from the balance (0 for administrators). */
  charged: number;
  /** Rate used to settle the final bill. */
  rate: number;
  /** One-time base credits from the current generation rule. */
  baseCredits?: number;
  estimatedSeconds: number;
  title: string;
  createdAt: string;
  settled: boolean;
  /** Finished library record, stored so a re-poll never re-uploads or re-bills. */
  resultJson?: string | null;
};

export async function saveHeygenJob(uid: string, job: HeygenJob): Promise<void> {
  await adminSetDoc(`users/${uid}/heygenJobs/${job.id}`, job as unknown as Record<string, unknown>);
}

export async function readHeygenJob(uid: string, id: string): Promise<HeygenJob | null> {
  const doc = await adminGetDoc(`users/${uid}/heygenJobs/${id}`);
  if (!doc?.ref) return null;
  return {
    id,
    ref: String(doc.ref),
    typeId: String(doc.typeId ?? "avatar-iii") as HeygenVideoTypeId,
    typeLabel: String(doc.typeLabel ?? "AI video"),
    quality: String(doc.quality ?? "standard") as HeygenQuality,
    aspect: String(doc.aspect ?? "16:9") as HeygenAspect,
    reserved: Number(doc.reserved ?? 0),
    charged: Number(doc.charged ?? 0),
    rate: Number(doc.rate ?? 0),
    baseCredits: Number(doc.baseCredits ?? 0),
    estimatedSeconds: Number(doc.estimatedSeconds ?? 0),
    title: String(doc.title ?? ""),
    createdAt: String(doc.createdAt ?? ""),
    settled: doc.settled === true,
    resultJson: typeof doc.resultJson === "string" ? doc.resultJson : null,
  };
}

export async function markHeygenJobSettled(
  uid: string,
  id: string,
  result?: unknown,
): Promise<void> {
  await adminSetDoc(`users/${uid}/heygenJobs/${id}`, {
    settled: true,
    ...(result === undefined ? {} : { resultJson: JSON.stringify(result) }),
  });
}

/* -------------------------------------------------------------------------- */
/* Credit usage ledger                                                       */
/* -------------------------------------------------------------------------- */

export type HeygenCostRecord = {
  id: string;
  uid: string;
  typeId: string;
  quality: string;
  seconds: number;
  credits: number;
  status: "completed" | "failed";
  createdAt: string;
};

export async function recordHeygenCost(record: Omit<HeygenCostRecord, "createdAt">): Promise<void> {
  try {
    await adminSetDoc(`heygenCosts/${record.id}`, {
      ...record,
      createdAt: new Date().toISOString(),
    } as unknown as Record<string, unknown>, false);
  } catch (error) {
    console.error("recordHeygenCost failed", error);
  }
}

export async function listHeygenCosts(limit = 100): Promise<HeygenCostRecord[]> {
  const { adminQuery } = await import("@/lib/firebase-admin.server");
  try {
    await stripLegacyHeygenPricingOnce();
    const rows = await adminQuery({ from: [{ collectionId: "heygenCosts" }], limit });
    return rows
      .map((row) => ({
        id: String(row.id ?? ""),
        uid: String(row.uid ?? ""),
        typeId: String(row.typeId ?? ""),
        quality: String(row.quality ?? ""),
        seconds: Number(row.seconds ?? 0),
        credits: Number(row.credits ?? 0),
        status: row.status === "failed" ? ("failed" as const) : ("completed" as const),
        createdAt: String(row.createdAt ?? ""),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    console.error("listHeygenCosts failed", error);
    return [];
  }
}
