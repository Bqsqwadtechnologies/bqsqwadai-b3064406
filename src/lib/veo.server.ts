/**
 * Veo video engine — model discovery, retries, long-running jobs.
 *
 * Google retires and renames Veo model ids frequently (e.g.
 * `veo-3.0-fast-generate-001` disappeared), so nothing here hardcodes a single
 * model: we list the models the configured API key can actually reach, rank
 * them, and fall back automatically when one stops working.
 */

import { logError } from "@/lib/analytics.server";

const API = "https://generativelanguage.googleapis.com";
const MODEL_TTL = 10 * 60 * 1000;

export type VeoSegmentSpec = { prompt: string; seconds: number; sceneIndex: number };

let modelCache: { models: string[]; at: number } | null = null;
/** Models that failed with a permanent error this isolate — skipped next time. */
const blocked = new Map<string, number>();
const BLOCK_TTL = 30 * 60 * 1000;

export function geminiVideoKey(): string {
  const key = process.env.GEMINI_API_KEY ?? process.env.Geminiapikey;
  if (!key || key.trim().length < 20) {
    throw new Error(
      "AI video generation is not configured yet. An administrator needs to add a valid Google AI key.",
    );
  }
  return key.trim();
}

function score(name: string): number {
  let value = 0;
  const m = /veo-(\d+)(?:\.(\d+))?/.exec(name);
  if (m) value += Number(m[1]) * 100 + Number(m[2] ?? 0) * 10;
  if (/preview/.test(name)) value -= 1; // prefer GA when both exist
  if (/lite/.test(name)) value -= 6; // lowest quality
  if (/fast/.test(name)) value += 2; // good speed/quality balance
  return value;
}

function isBlocked(model: string): boolean {
  const at = blocked.get(model);
  if (at === undefined) return false;
  if (Date.now() - at > BLOCK_TTL) {
    blocked.delete(model);
    return false;
  }
  return true;
}

/** Every Veo model this API key can start a long-running job on, best first. */
export async function listVeoModels(force = false): Promise<string[]> {
  if (!force && modelCache && Date.now() - modelCache.at < MODEL_TTL) return modelCache.models;
  const res = await fetch(`${API}/v1beta/models?pageSize=200`, {
    headers: { "x-goog-api-key": geminiVideoKey() },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[veo] ListModels failed ${res.status}: ${detail.slice(0, 300)}`);
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        "The AI video service rejected this account's key. An administrator needs to check the key's permissions.",
      );
    }
    throw new Error("The AI video service is unreachable right now. Please try again shortly.");
  }
  const json = (await res.json()) as {
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  };
  const models = (json.models ?? [])
    .filter(
      (m) =>
        typeof m.name === "string" &&
        /veo/i.test(m.name) &&
        (m.supportedGenerationMethods ?? []).some((s) => /predictLongRunning/i.test(s)),
    )
    .map((m) => String(m.name).replace(/^models\//, ""))
    .sort((a, b) => score(b) - score(a));
  modelCache = { models, at: Date.now() };
  console.info(`[veo] usable models: ${models.join(", ") || "none"}`);
  return models;
}

/** Validate key, permissions and model availability before charging anybody. */
export async function veoPreflight(): Promise<{ models: string[] }> {
  const models = (await listVeoModels()).filter((m) => !isBlocked(m));
  if (models.length === 0) {
    const all = await listVeoModels(true);
    if (all.length === 0) {
      throw new Error(
        "Video generation is temporarily unavailable — no supported video model is enabled on this account. Please try again later.",
      );
    }
    return { models: all };
  }
  return { models };
}

/** Veo accepts only a few clip lengths; snap to the closest allowed value. */
const ALLOWED_SEGMENT_SECONDS = [4, 6, 8];

export function snapSegmentSeconds(seconds: number): number {
  const s = Math.max(1, Math.round(seconds));
  return ALLOWED_SEGMENT_SECONDS.reduce((best, value) =>
    Math.abs(value - s) < Math.abs(best - s) ? value : best,
  );
}

/**
 * Choose the combination of allowed clip lengths whose total is closest to the
 * requested duration (fewest shots wins ties). A 10s request becomes 6+4, a 15s
 * request 8+6 (14s) or 8+4+4 (16s) — never a silent single 4s clip.
 */
export function planSegmentLengths(totalSeconds: number): number[] {
  const target = Math.max(4, Math.min(120, Math.round(totalSeconds)));
  let best: number[] = [snapSegmentSeconds(target)];
  let bestScore = Number.POSITIVE_INFINITY;
  const max = Math.ceil(target / 4) + 1;
  for (let eights = 0; eights <= max; eights += 1) {
    for (let sixes = 0; sixes <= max; sixes += 1) {
      for (let fours = 0; fours <= max; fours += 1) {
        const count = eights + sixes + fours;
        if (count === 0 || count > 12) continue;
        const sum = eights * 8 + sixes * 6 + fours * 4;
        if (sum > target + 4) continue;
        // Prefer plans that meet or exceed the requested length: the user's
        // selected duration is never quietly shortened when a longer, equally
        // close combination exists.
        const score = Math.abs(sum - target) * 100 + (sum < target ? 50 : 0) + count;
        if (score < bestScore) {
          bestScore = score;
          best = [
            ...Array.from({ length: eights }, () => 8),
            ...Array.from({ length: sixes }, () => 6),
            ...Array.from({ length: fours }, () => 4),
          ];
        }
      }
    }
  }
  return best;
}

/**
 * Split a requested total length (e.g. 9s, 15s, 30s, 60s) into clip segments
 * the model can actually render, each with a continuation prompt. `sceneCount`
 * (the number of reference images the user attached) spreads the shots across
 * the uploaded scenes so image 1 drives scene 1, image 2 scene 2 and so on.
 */
export function planSegments(
  prompt: string,
  totalSeconds: number,
  options?: { sceneCount?: number; sceneNotes?: string[] },
): VeoSegmentSpec[] {
  const lengths = planSegmentLengths(totalSeconds);
  const total = lengths.reduce((n, s) => n + s, 0);
  const scenes = Math.max(1, Math.min(options?.sceneCount ?? 1, lengths.length));
  const notes = options?.sceneNotes ?? [];
  return lengths.map((seconds, i) => {
    const sceneIndex =
      scenes > 1 ? Math.min(scenes - 1, Math.floor((i * scenes) / lengths.length)) : 0;
    const sceneNote =
      scenes > 1
        ? `\n\nThis shot renders reference scene ${sceneIndex + 1} of ${scenes}: keep the subject, styling and setting of that reference image.${notes[sceneIndex] ? ` ${notes[sceneIndex]}` : ""}`
        : "";
    if (lengths.length === 1) return { prompt: `${prompt}${sceneNote}`, seconds, sceneIndex };
    const continuation =
      i === 0
        ? "Open the sequence and establish the scene."
        : `Continue seamlessly from shot ${i}: the same character(s), faces, wardrobe, props, location, lighting and colour grade, with fresh camera movement so the sequence keeps progressing. Do not change the main character or the environment.`;
    return {
      seconds,
      sceneIndex,
      prompt: `${prompt}\n\nThis is shot ${i + 1} of ${lengths.length} in one continuous ${total}-second sequence. ${continuation}${sceneNote}`,
    };
  });
}

function friendlyStartError(status: number, detail: string): string {
  const lower = detail.toLowerCase();
  if (status === 400 && lower.includes("safety"))
    return "That prompt was blocked by the video safety filter. Try rephrasing it without real people or trademarked characters.";
  if (status === 400)
    return "The video request was rejected. Try a simpler prompt, a shorter length or a lower quality.";
  if (status === 401 || status === 403)
    return "The video service rejected this account's credentials. An administrator needs to check the AI key and its permissions.";
  if (status === 404) return "The selected video model is no longer available.";
  if (status === 429)
    return "The video service is at capacity right now. Please try again in a few minutes.";
  if (status === 402)
    return "The video service is out of provider credits. An administrator needs to top up billing.";
  if (status >= 500)
    return "The video service had a temporary problem. Please try again in a moment.";
  return "The video job could not be started. Please try again.";
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

/** Distinguish "busy, retry" from "this key has no video quota at all". */
function isQuotaExhausted(status: number, detail: string): boolean {
  return status === 429 && /quota|billing|plan/i.test(detail);
}

async function startOnModel(
  model: string,
  input: {
    prompt: string;
    resolution: "720p" | "1080p";
    seconds: number;
    reference?: { dataUrl: string; mimeType: string };
  },
): Promise<{ operation: string } | { retry: true } | { permanent: string }> {
  const body = {
    instances: [
      input.reference
        ? {
            prompt: input.prompt,
            image: {
              bytesBase64Encoded: input.reference.dataUrl.slice(
                input.reference.dataUrl.indexOf(",") + 1,
              ),
              mimeType: input.reference.mimeType,
            },
          }
        : { prompt: input.prompt },
    ],
    parameters: {
      aspectRatio: "16:9",
      resolution: input.resolution,
      durationSeconds: snapSegmentSeconds(input.seconds),
    },
  };
  const res = await fetch(`${API}/v1beta/models/${model}:predictLongRunning`, {
    method: "POST",
    headers: { "x-goog-api-key": geminiVideoKey(), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    const json = (await res.json()) as { name?: string };
    if (!json.name) return { permanent: "The video job did not return a job reference." };
    return { operation: json.name };
  }
  const detail = await res.text().catch(() => "");
  console.error(`[veo] start failed model=${model} status=${res.status} ${detail.slice(0, 400)}`);
  if (isQuotaExhausted(res.status, detail)) {
    return {
      permanent:
        "Video generation is temporarily unavailable: the platform's video quota is exhausted. An administrator needs to enable billing or raise the quota on the Google AI key.",
    };
  }
  if (RETRYABLE.has(res.status)) return { retry: true };
  if (res.status === 404 || res.status === 400) {
    // Model gone, or it rejected a parameter it does not support — try the next.
    if (res.status === 404) blocked.set(model, Date.now());
    return { permanent: friendlyStartError(res.status, detail) };
  }
  return { permanent: friendlyStartError(res.status, detail) };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Start one Veo clip, walking the ranked model list and retrying transient
 * failures. Returns the long-running operation name plus the model used.
 */
export async function startVeoClip(input: {
  prompt: string;
  resolution: "720p" | "1080p";
  seconds: number;
  reference?: { dataUrl: string; mimeType: string };
  models?: string[];
  uid?: string | null;
}): Promise<{ operation: string; model: string }> {
  let lastMessage = "Video generation is unavailable right now. Please try again shortly.";
  let models: string[] = [];
  try {
    models = (input.models ?? (await veoPreflight()).models).filter((m) => !isBlocked(m));
  } catch (error) {
    lastMessage = error instanceof Error ? error.message : lastMessage;
  }
  for (const model of models.length > 0 ? models : (await listVeoModels(true)).slice(0, 3)) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await startOnModel(model, input);
      if ("operation" in result) {
        console.info(`[veo] started ${result.operation} on ${model} (${input.seconds}s)`);
        return { operation: result.operation, model };
      }
      if ("permanent" in result) {
        lastMessage = result.permanent;
        break;
      }
      await sleep(1200 * (attempt + 1));
      lastMessage = "The video service is busy. Please try again in a few minutes.";
    }
  }
  // Primary engine unavailable (no quota, no reachable model): keep normal
  // text-to-video working on the managed backup engine.
  const backup = await import("@/lib/gateway-video.server");
  if (backup.gatewayVideoConfigured()) {
    try {
      const started = await backup.startGatewayVideo({
        prompt: input.prompt,
        seconds: input.seconds,
        resolution: input.resolution,
        ...(input.reference ? { reference: input.reference } : {}),
      });
      console.info(`[veo] started on backup engine ${started.operation}`);
      return started;
    } catch (error) {
      lastMessage = error instanceof Error ? error.message : lastMessage;
    }
  }
  await logError({ uid: input.uid ?? null, source: "veo-start", message: lastMessage });
  throw new Error(lastMessage);
}

export type VeoClipResult =
  | { status: "pending" }
  | { status: "ready"; bytes: Uint8Array }
  | { status: "failed"; message: string };

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function pollVeoClip(name: string): Promise<VeoClipResult> {
  if (name.startsWith("gw:")) {
    const backup = await import("@/lib/gateway-video.server");
    return backup.pollGatewayVideo(name);
  }
  const key = geminiVideoKey();
  const res = await fetch(`${API}/v1beta/${name}`, { headers: { "x-goog-api-key": key } });
  if (!res.ok) {
    if (RETRYABLE.has(res.status)) return { status: "pending" };
    const detail = await res.text().catch(() => "");
    console.error(`[veo] poll failed ${res.status} ${detail.slice(0, 300)}`);
    return { status: "failed", message: "We lost track of that video job. Please try again." };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (!json.done) return { status: "pending" };
  if (json.error) {
    const raw = String(json.error.message ?? "");
    console.error(`[veo] job error ${name}: ${raw.slice(0, 400)}`);
    return {
      status: "failed",
      message: /safety|policy|blocked/i.test(raw)
        ? "The video was blocked by the safety filter. Try rephrasing your prompt."
        : "The video could not be rendered. Your credits have been refunded — please try again.",
    };
  }
  const sample =
    json.response?.generateVideoResponse?.generatedSamples?.[0] ??
    json.response?.generatedSamples?.[0] ??
    json.response?.videos?.[0];
  const inlineB64: string | undefined =
    sample?.video?.bytesBase64Encoded ?? sample?.bytesBase64Encoded;
  if (inlineB64) return { status: "ready", bytes: base64ToBytes(inlineB64) };
  const uri: string | undefined = sample?.video?.uri ?? sample?.uri ?? sample?.video?.url;
  if (!uri) return { status: "failed", message: "The video job finished without a file." };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const file = await fetch(uri, { headers: { "x-goog-api-key": key } });
    if (file.ok) return { status: "ready", bytes: new Uint8Array(await file.arrayBuffer()) };
    if (!RETRYABLE.has(file.status)) break;
    await sleep(1000 * (attempt + 1));
  }
  return { status: "failed", message: "The finished video could not be downloaded." };
}
