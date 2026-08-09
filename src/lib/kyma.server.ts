/**
 * Kyma video provider — server-only.
 *
 * Kyma is BQ Sqwad's primary video-generation provider (default model
 * "Kling 2.5 Pro"). It plugs into the existing studio video pipeline
 * (`studio.server.ts` → `studio-actions.server.ts`) exactly like Veo/Kling:
 * a job reference string is stored on the video job and polled through
 * `pollVideoOperation`.
 *
 * The API key is read from the backend secret `KYMA_API_KEY` (legacy name
 * `Kymaapi` also accepted) INSIDE each call — never at module scope, never
 * returned to the browser, never logged in full.
 */
import { logError, logUsage } from "@/lib/analytics.server";
import type { VideoModelConfig } from "@/lib/video-models";

const BASE_URL = "https://kymaapi.com/v1";

/** `kyma:<jobId>` — encoded so job polling needs no schema change. */
export function kymaRef(jobId: string): string {
  return `kyma:${jobId}`;
}

export function parseKymaRef(ref: string): string | null {
  if (!ref.startsWith("kyma:")) return null;
  const id = ref.slice("kyma:".length).trim();
  return id.length > 0 ? id : null;
}

function apiKey(): string | null {
  const key = (process.env.KYMA_API_KEY ?? process.env.Kymaapi ?? "").trim();
  return key.length > 8 ? key : null;
}

export function kymaConfigured(): boolean {
  return apiKey() !== null;
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function friendly(status: number, detail: string): string {
  const lower = detail.toLowerCase();
  if (status === 400 && /safety|moderation|policy|nsfw|blocked/.test(lower))
    return "That prompt was blocked by the video safety filter. Please rephrase it and try again.";
  if (status === 400 || status === 422)
    return "The video request was rejected. Try a simpler prompt or a different length.";
  if (status === 401 || status === 403)
    return "The video service rejected this account's credentials. An administrator needs to check the video API configuration.";
  if (status === 404) return "The selected video model is no longer available.";
  if (status === 429) return "The video service is busy right now. Please try again in a few minutes.";
  if (status === 402 || /balance|quota|insufficient|credit/.test(lower))
    return "The video service is out of provider capacity. An administrator has been notified.";
  if (status >= 500) return "The video service had a temporary problem. Please try again in a moment.";
  return "The video job could not be started. Please try again.";
}

type KymaResponse =
  | { ok: true; json: Record<string, unknown> }
  | { ok: false; status: number; detail: string };

async function kymaFetch(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
): Promise<KymaResponse> {
  const key = apiKey();
  if (!key) {
    throw new Error(
      "AI video generation is not configured yet. An administrator needs to add the video API key.",
    );
  }
  let last: KymaResponse = { ok: false, status: 503, detail: "unreachable" };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        method: init.method,
        headers: {
          Authorization: `Bearer ${key}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      last = { ok: false, status: 503, detail: "network error" };
      await sleep(700 * (attempt + 1));
      continue;
    }
    const text = await res.text().catch(() => "");
    if (res.ok) {
      try {
        return { ok: true, json: (JSON.parse(text) ?? {}) as Record<string, unknown> };
      } catch {
        return { ok: false, status: 502, detail: "malformed provider response" };
      }
    }
    last = { ok: false, status: res.status, detail: text.slice(0, 400) };
    if (!RETRYABLE.has(res.status)) break;
    await sleep(900 * (attempt + 1));
  }
  return last;
}

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = obj[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function jobId(payload: Record<string, unknown>): string | null {
  const data = (payload.data ?? payload) as Record<string, unknown>;
  const raw = pick(data, ["id", "job_id", "jobId", "task_id", "taskId", "generation_id"]);
  return typeof raw === "string" || typeof raw === "number" ? String(raw) : null;
}

/** Split a requested duration into shots the provider renders natively. */
export function planKymaSegments(
  model: VideoModelConfig,
  prompt: string,
  totalSeconds: number,
): Array<{ prompt: string; seconds: number }> {
  const supported = [...model.providerDurations].sort((a, b) => b - a);
  const longest = supported[0] ?? totalSeconds;
  const shortest = supported[supported.length - 1] ?? totalSeconds;
  const shots: number[] = [];
  let remaining = Math.max(1, Math.round(totalSeconds));
  while (remaining > 0) {
    const next = supported.find((s) => s <= remaining) ?? shortest;
    shots.push(next);
    remaining -= next;
    if (shots.length > 12) break;
  }
  if (shots.length === 0) shots.push(Math.min(longest, Math.round(totalSeconds)));
  const count = shots.length;
  if (count === 1) return [{ prompt, seconds: shots[0]! }];
  return shots.map((seconds, index) => ({
    seconds,
    prompt:
      `${prompt}\n\nThis is shot ${index + 1} of ${count} in one continuous sequence.` +
      (index === 0
        ? " Open the sequence and establish the scene."
        : ` Continue seamlessly from shot ${index}: same subject, wardrobe, lighting, colour grade and location, with fresh camera movement.`),
  }));
}

export async function startKymaJob(input: {
  model: VideoModelConfig;
  prompt: string;
  seconds: number;
  reference?: { dataUrl: string; mimeType: string };
  uid?: string | null;
}): Promise<{ operation: string; model: string }> {
  const body: Record<string, unknown> = {
    model: input.model.providerModel,
    prompt: input.prompt.slice(0, 2500),
    duration: Math.max(1, Math.round(input.seconds)),
  };
  if (input.reference && input.model.imageToVideo) {
    body.image = input.reference.dataUrl;
  }

  const res = await kymaFetch("/videos/generations", { method: "POST", body });
  if (!res.ok) {
    const message = friendly(res.status, res.detail);
    // Technical detail stays in the admin-visible logs only.
    console.error(`[kyma] start failed ${res.status} ${res.detail}`);
    await logError({ uid: input.uid ?? null, source: "kyma-start", message });
    throw new Error(message);
  }
  const id = jobId(res.json);
  if (!id) {
    const message = "The video job did not return a job reference. Please try again.";
    console.error(`[kyma] start returned no job id: ${JSON.stringify(res.json).slice(0, 300)}`);
    await logError({ uid: input.uid ?? null, source: "kyma-start", message });
    throw new Error(message);
  }
  console.info(`[kyma] started ${id} on ${input.model.providerModel} (${body.duration}s)`);
  void logUsage({
    uid: input.uid ?? null,
    feature: "video-kyma",
    model: input.model.providerModel,
  }).catch(() => {});
  return { operation: kymaRef(id), model: input.model.providerModel };
}

export type KymaJobResult =
  | { status: "pending"; progress?: number }
  | { status: "ready"; bytes: Uint8Array }
  | { status: "failed"; message: string };

function resultUrl(payload: Record<string, unknown>): string | null {
  const data = (payload.data ?? payload) as Record<string, unknown>;
  const direct = pick(data, ["video_url", "videoUrl", "url", "result_url", "output_url"]);
  if (typeof direct === "string") return direct;
  const containers = [data.output, data.result, data.videos, data.assets, data.outputs];
  for (const container of containers) {
    if (typeof container === "string") return container;
    if (Array.isArray(container)) {
      for (const entry of container) {
        if (typeof entry === "string") return entry;
        if (entry && typeof entry === "object") {
          const nested = pick(entry as Record<string, unknown>, ["url", "video_url", "videoUrl"]);
          if (typeof nested === "string") return nested;
        }
      }
    } else if (container && typeof container === "object") {
      const nested = pick(container as Record<string, unknown>, [
        "url",
        "video_url",
        "videoUrl",
      ]);
      if (typeof nested === "string") return nested;
    }
  }
  return null;
}

export async function pollKymaJob(ref: string): Promise<KymaJobResult> {
  const id = parseKymaRef(ref);
  if (!id) return { status: "failed", message: "We lost track of that video job. Please try again." };

  const res = await kymaFetch(`/videos/generations/${encodeURIComponent(id)}`, { method: "GET" });
  if (!res.ok) {
    if (RETRYABLE.has(res.status)) return { status: "pending" };
    console.error(`[kyma] poll failed ${res.status} ${res.detail}`);
    return { status: "failed", message: friendly(res.status, res.detail) };
  }
  const data = (res.json.data ?? res.json) as Record<string, unknown>;
  const status = String(pick(data, ["status", "state", "task_status"]) ?? "queued").toLowerCase();
  const progressRaw = Number(pick(data, ["progress", "percent"]) ?? NaN);
  const progress = Number.isFinite(progressRaw) ? progressRaw : undefined;

  if (/fail|error/.test(status)) {
    const detail = String(pick(data, ["error", "message", "failure_reason"]) ?? "");
    console.error(`[kyma] job ${id} failed: ${detail.slice(0, 300)}`);
    return {
      status: "failed",
      message: /safety|moderation|policy|nsfw/i.test(detail)
        ? "The video was blocked by the safety filter. Try rephrasing your prompt."
        : "The video could not be rendered. Your reserved credits have been returned — please try again.",
    };
  }
  if (/cancel/.test(status)) {
    return {
      status: "failed",
      message: "The video job was cancelled. Your reserved credits have been returned.",
    };
  }
  if (!/success|succeed|complete|done|ready|finish/.test(status)) {
    return { status: "pending", progress };
  }

  const url = resultUrl(res.json);
  if (!url) {
    console.error(`[kyma] job ${id} completed without a file`);
    return { status: "failed", message: "The video job finished without a file." };
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const file = await fetch(url).catch(() => null);
    if (file?.ok) return { status: "ready", bytes: new Uint8Array(await file.arrayBuffer()) };
    if (file && !RETRYABLE.has(file.status)) break;
    await sleep(1200 * (attempt + 1));
  }
  return { status: "failed", message: "The finished video could not be downloaded." };
}

/** Lightweight connection check for the admin console (no generation cost). */
export async function kymaStatus(): Promise<{ configured: boolean; ok: boolean; message: string }> {
  if (!kymaConfigured()) {
    return { configured: false, ok: false, message: "No video API key is configured." };
  }
  try {
    const res = await kymaFetch("/models", { method: "GET" });
    if (res.ok) return { configured: true, ok: true, message: "Connected." };
    if (res.status === 404) return { configured: true, ok: true, message: "Connected." };
    return { configured: true, ok: false, message: friendly(res.status, res.detail) };
  } catch (error) {
    return {
      configured: true,
      ok: false,
      message: error instanceof Error ? error.message : "Connection check failed.",
    };
  }
}
