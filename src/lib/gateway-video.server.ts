/**
 * Backup scene engine for normal text-to-video renders.
 *
 * The primary engine is called with the platform's own Google key; when that
 * key is out of video quota (or momentarily unavailable) this managed engine
 * keeps text-to-video working. Job ids are prefixed with `gw:` so the poller
 * knows which engine owns the job.
 */

const BASE = "https://ai.gateway.lovable.dev/v1/videos";
export const GATEWAY_PREFIX = "gw:";

function key(): string {
  const value = process.env['LOVABLE_API_KEY'];
  if (!value) throw new Error("The backup video engine is not configured.");
  return value;
}

function snap(seconds: number): "4" | "6" | "8" {
  const s = Math.max(1, Math.round(seconds));
  if (s <= 5) return "4";
  if (s <= 7) return "6";
  return "8";
}

export function gatewayVideoConfigured(): boolean {
  return Boolean(process.env['LOVABLE_API_KEY']);
}

/** Start one clip. Returns an operation name understood by `pollGatewayVideo`. */
export async function startGatewayVideo(input: {
  prompt: string;
  seconds: number;
  resolution: "720p" | "1080p";
  reference?: { dataUrl: string; mimeType: string };
}): Promise<{ operation: string; model: string }> {
  const seconds = snap(input.seconds);
  // 1080p is 8-second-only on this engine.
  const size = input.resolution === "1080p" && seconds === "8" ? "1920x1080" : "1280x720";
  const res = await fetch(BASE, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "google/veo-3.1-lite",
      prompt: input.prompt,
      seconds,
      size,
      ...(input.reference ? { input_reference: input.reference.dataUrl } : {}),
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[gateway-video] start failed ${res.status} ${detail.slice(0, 400)}`);
    if (res.status === 429)
      throw new Error("The video service is at capacity right now. Please try again in a few minutes.");
    if (res.status === 402)
      throw new Error("Video generation is temporarily unavailable — the platform's video balance needs a top-up.");
    if (res.status === 400)
      throw new Error("That video request was rejected. Try a simpler prompt, a shorter length or a lower quality.");
    throw new Error("The video job could not be started. Please try again.");
  }
  const job = (await res.json()) as { id?: string };
  if (!job.id) throw new Error("The video job did not return a job reference.");
  return { operation: `${GATEWAY_PREFIX}${job.id}`, model: "bq-scene-engine" };
}

export async function pollGatewayVideo(
  operation: string,
): Promise<{ status: "pending" } | { status: "ready"; bytes: Uint8Array } | { status: "failed"; message: string }> {
  const id = operation.slice(GATEWAY_PREFIX.length);
  const res = await fetch(`${BASE}/${id}`, { headers: { Authorization: `Bearer ${key()}` } });
  if (!res.ok) {
    if (res.status >= 500 || res.status === 429) return { status: "pending" };
    return { status: "failed", message: "We lost track of that video job. Please try again." };
  }
  const job = (await res.json()) as {
    status?: string;
    error?: { code?: string; message?: string };
  };
  if (job.status === "failed") {
    return {
      status: "failed",
      message:
        job.error?.code === "moderation_blocked"
          ? "The video was blocked by the safety filter. Try rephrasing your prompt."
          : (job.error?.message ?? "The video could not be rendered. Your credits have been refunded."),
    };
  }
  if (job.status !== "completed") return { status: "pending" };
  const file = await fetch(`${BASE}/${id}/content`, {
    headers: { Authorization: `Bearer ${key()}` },
  });
  if (!file.ok) return { status: "failed", message: "The finished video could not be downloaded." };
  return { status: "ready", bytes: new Uint8Array(await file.arrayBuffer()) };
}
