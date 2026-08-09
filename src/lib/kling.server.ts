/**
 * Kling AI video provider — server-only.
 *
 * Slots into the existing BQ Sqwad video pipeline (studio.server.ts →
 * studio-actions.server.ts) alongside Veo. Nothing here ever reaches the
 * client: the key is read from the backend secret `KLING_API_KEY` (legacy
 * name `Klingapi` also accepted) inside each call, never at module scope.
 */

import { logError, logUsage } from "@/lib/analytics.server";
import type { QualityLevel } from "@/lib/quality-pricing";

const HOSTS = ["https://api-singapore.klingai.com", "https://api.klingai.com"];

export type KlingKind = "text2video" | "image2video";

/** `kling:<kind>:<taskId>` — encoded so poll routing needs no schema change. */
export function klingRef(kind: KlingKind, taskId: string): string {
  return `kling:${kind}:${taskId}`;
}

export function parseKlingRef(ref: string): { kind: KlingKind; taskId: string } | null {
  if (!ref.startsWith("kling:")) return null;
  const [, kind, taskId] = ref.split(":");
  if (!taskId) return null;
  return { kind: kind === "image2video" ? "image2video" : "text2video", taskId };
}

function rawKey(): string | null {
  const key = process.env.KLING_API_KEY ?? process.env.Klingapi ?? "";
  return key.trim().length > 8 ? key.trim() : null;
}

export function klingConfigured(): boolean {
  return rawKey() !== null;
}

function b64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Kling issues an Access Key / Secret Key pair and expects a short-lived
 * HS256 JWT. A single opaque token is also supported (used as-is).
 */
async function authHeader(): Promise<string> {
  const key = rawKey();
  if (!key) {
    throw new Error(
      "Kling video generation is not configured yet. An administrator needs to add the Kling API key.",
    );
  }
  const [access, secret] = key.includes(":")
    ? key.split(":").map((p) => p.trim())
    : key.includes("|")
      ? key.split("|").map((p) => p.trim())
      : [null, null];
  if (!access || !secret) return `Bearer ${key}`;

  const now = Math.floor(Date.now() / 1000);
  const encoder = new TextEncoder();
  const header = b64url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64url(encoder.encode(JSON.stringify({ iss: access, exp: now + 1800, nbf: now - 5 })));
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(`${header}.${payload}`)),
  );
  return `Bearer ${header}.${payload}.${b64url(sig)}`;
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function friendly(status: number, detail: string): string {
  const lower = detail.toLowerCase();
  if (status === 400 && /risk|sensitive|safety|policy/.test(lower))
    return "That prompt was blocked by the video safety filter. Try rephrasing it.";
  if (status === 400) return "The video request was rejected. Try a simpler prompt or a shorter length.";
  if (status === 401 || status === 403)
    return "The Kling video service rejected this account's credentials. An administrator needs to check the Kling API key.";
  if (status === 404) return "The selected Kling model is no longer available.";
  if (status === 429) return "The video service is at capacity right now. Please try again in a few minutes.";
  if (status === 402 || /balance|quota|insufficient/.test(lower))
    return "The Kling account is out of provider credits. An administrator needs to top up Kling billing.";
  if (status >= 500) return "The video service had a temporary problem. Please try again in a moment.";
  return "The video job could not be started. Please try again.";
}

async function klingFetch(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
): Promise<{ ok: true; json: Record<string, unknown> } | { ok: false; status: number; detail: string }> {
  const auth = await authHeader();
  let last = { ok: false as const, status: 503, detail: "unreachable" };
  for (const host of HOSTS) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let res: Response;
      try {
        res = await fetch(`${host}${path}`, {
          method: init.method,
          headers: { Authorization: auth, "content-type": "application/json" },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
        });
      } catch {
        last = { ok: false, status: 503, detail: "network error" };
        await sleep(600 * (attempt + 1));
        continue;
      }
      const text = await res.text().catch(() => "");
      if (res.ok) {
        try {
          return { ok: true, json: JSON.parse(text) as Record<string, unknown> };
        } catch {
          return { ok: false, status: 502, detail: "invalid response" };
        }
      }
      last = { ok: false, status: res.status, detail: text.slice(0, 400) };
      if (!RETRYABLE.has(res.status)) break;
      await sleep(800 * (attempt + 1));
    }
    // 401/403 is a credentials problem, not a region problem — don't retry hosts.
    if (last.status === 401 || last.status === 403) break;
  }
  return last;
}

/** Kling renders 5s or 10s clips; longer requests are split into shots. */
export function snapKlingSeconds(seconds: number): 5 | 10 {
  return Math.round(seconds) >= 8 ? 10 : 5;
}

export function planKlingSegments(prompt: string, totalSeconds: number): Array<{ prompt: string; seconds: 5 | 10 }> {
  const total = Math.max(5, Math.round(totalSeconds));
  const count = Math.max(1, Math.ceil(total / 10));
  const per = snapKlingSeconds(total / count);
  if (count === 1) return [{ prompt, seconds: per }];
  return Array.from({ length: count }, (_, i) => ({
    seconds: per,
    prompt:
      `${prompt}\n\nThis is shot ${i + 1} of ${count} in one continuous ${total}-second sequence. ` +
      (i === 0
        ? "Open the sequence and establish the scene."
        : `Continue seamlessly from shot ${i}: same subject, wardrobe, lighting, colour grade and location, with fresh camera movement.`),
  }));
}

/** Higher quality tiers use Kling's "pro" render mode. */
export function klingMode(quality: QualityLevel): "std" | "pro" {
  return quality === "2k" || quality === "4k" ? "pro" : "std";
}

export function klingModel(configured?: string | null): string {
  const value = (configured ?? "").trim();
  return value.length > 0 ? value : "kling-v2-1";
}

export async function startKlingClip(input: {
  prompt: string;
  seconds: number;
  quality: QualityLevel;
  model?: string | null;
  reference?: { dataUrl: string; mimeType: string };
  uid?: string | null;
}): Promise<{ operation: string; model: string }> {
  const kind: KlingKind = input.reference ? "image2video" : "text2video";
  const model = klingModel(input.model);
  const body: Record<string, unknown> = {
    model_name: model,
    prompt: input.prompt.slice(0, 2500),
    duration: String(snapKlingSeconds(input.seconds)),
    mode: klingMode(input.quality),
    cfg_scale: 0.5,
  };
  if (input.reference) {
    body.image = input.reference.dataUrl.slice(input.reference.dataUrl.indexOf(",") + 1);
  } else {
    body.aspect_ratio = "16:9";
  }

  const res = await klingFetch(`/v1/videos/${kind}`, { method: "POST", body });
  if (!res.ok) {
    const message = friendly(res.status, res.detail);
    console.error(`[kling] start failed ${res.status} ${res.detail}`);
    await logError({ uid: input.uid ?? null, source: "kling-start", message });
    throw new Error(message);
  }
  const data = res.json.data as { task_id?: string } | undefined;
  const taskId = data?.task_id ?? (res.json as { task_id?: string }).task_id;
  if (!taskId) {
    const message = "The video job did not return a job reference.";
    await logError({ uid: input.uid ?? null, source: "kling-start", message });
    throw new Error(message);
  }
  console.info(`[kling] started ${taskId} on ${model} (${body.duration}s, ${body.mode})`);
  void logUsage({ uid: input.uid ?? null, feature: "video-kling", model }).catch(() => {});
  return { operation: klingRef(kind, String(taskId)), model };
}

export type KlingClipResult =
  | { status: "pending"; progress?: number }
  | { status: "ready"; bytes: Uint8Array }
  | { status: "failed"; message: string };

export async function pollKlingClip(ref: string): Promise<KlingClipResult> {
  const parsed = parseKlingRef(ref);
  if (!parsed) return { status: "failed", message: "We lost track of that video job. Please try again." };

  const res = await klingFetch(`/v1/videos/${parsed.kind}/${parsed.taskId}`, { method: "GET" });
  if (!res.ok) {
    if (RETRYABLE.has(res.status)) return { status: "pending" };
    console.error(`[kling] poll failed ${res.status} ${res.detail}`);
    return { status: "failed", message: friendly(res.status, res.detail) };
  }
  const data = (res.json.data ?? {}) as {
    task_status?: string;
    task_status_msg?: string;
    task_result?: { videos?: Array<{ url?: string }> };
  };
  const status = String(data.task_status ?? "submitted");
  if (status === "failed" || status === "canceled" || status === "cancelled") {
    const raw = String(data.task_status_msg ?? "");
    console.error(`[kling] job ${parsed.taskId} ${status}: ${raw.slice(0, 300)}`);
    return {
      status: "failed",
      message:
        status === "failed" && /risk|sensitive|safety|policy/i.test(raw)
          ? "The video was blocked by the safety filter. Try rephrasing your prompt."
          : status === "failed"
            ? "The video could not be rendered. Your credits have been refunded — please try again."
            : "The video job was canceled. Your credits have been refunded.",
    };
  }
  if (status !== "succeed" && status !== "succeeded") return { status: "pending" };

  const url = data.task_result?.videos?.[0]?.url;
  if (!url) return { status: "failed", message: "The video job finished without a file." };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const file = await fetch(url);
    if (file.ok) return { status: "ready", bytes: new Uint8Array(await file.arrayBuffer()) };
    if (!RETRYABLE.has(file.status)) break;
    await sleep(1000 * (attempt + 1));
  }
  return { status: "failed", message: "The finished video could not be downloaded." };
}

/** Lightweight connection check for the admin console (no generation cost). */
export async function klingStatus(): Promise<{ configured: boolean; ok: boolean; message: string }> {
  if (!klingConfigured()) {
    return { configured: false, ok: false, message: "No Kling API key is configured." };
  }
  const res = await klingFetch("/v1/videos/text2video?pageNum=1&pageSize=1", { method: "GET" });
  if (res.ok) return { configured: true, ok: true, message: "Connected." };
  if (res.status === 404) return { configured: true, ok: true, message: "Connected (no tasks yet)." };
  return { configured: true, ok: false, message: friendly(res.status, res.detail) };
}
