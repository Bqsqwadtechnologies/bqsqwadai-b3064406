/**
 * BQ Sqwad AI Agent — video generation (server only, admin-only).
 *
 * Honest boundaries (do not remove):
 *  - This is the Agent's OWN video capability. It never uses HeyGen, and no
 *    video generated or uploaded for Agent training is ever sent to HeyGen.
 *  - The provider credential is read from the server environment inside each
 *    call and is never returned to the browser.
 *  - When no provider is configured the caller gets a real "not configured"
 *    answer instead of a simulated clip.
 *
 * Flow: create job → poll → on completion download the MP4 and store it in
 * managed storage, then serve it through the app's signed `/api/file` route.
 *
 * Firestore: agentVideos/{id}
 */
import { adminGetDoc, adminListDocs, adminSetDoc } from "./firebase-admin.server";

const COLLECTION = "agentVideos";
const GATEWAY = "https://ai.gateway.lovable.dev/v1/videos";
const MODEL = "google/veo-3.1-lite";

export type AgentVideoRecord = {
  id: string;
  prompt: string;
  status: "queued" | "generating" | "storing" | "ready" | "failed";
  stage: string;
  progress: number;
  url: string;
  seconds: number;
  error: string;
  createdAt: string;
  updatedAt: string;
};

function key(): string | null {
  const value = (process.env.LOVABLE_API_KEY ?? "").trim();
  return value.length > 8 ? value : null;
}

export function agentVideoConfigured(): { available: boolean; note: string } {
  return key()
    ? {
        available: true,
        note: `Configured — the Agent renders video with ${MODEL} through the secure backend (never HeyGen).`,
      }
    : {
        available: false,
        note: "No Agent video provider credential is configured on the server, so the Agent cannot generate video.",
      };
}

function decode(row: Record<string, unknown>): AgentVideoRecord {
  const status = String(row.status ?? "queued") as AgentVideoRecord["status"];
  return {
    id: String(row.id ?? ""),
    prompt: String(row.prompt ?? ""),
    status: ["queued", "generating", "storing", "ready", "failed"].includes(status)
      ? status
      : "queued",
    stage: String(row.stage ?? ""),
    progress: Math.max(0, Math.min(100, Number(row.progress) || 0)),
    url: String(row.url ?? ""),
    seconds: Number(row.seconds) || 0,
    error: String(row.error ?? ""),
    createdAt: String(row.createdAt ?? ""),
    updatedAt: String(row.updatedAt ?? ""),
  };
}

async function save(id: string, values: Record<string, unknown>): Promise<AgentVideoRecord> {
  await adminSetDoc(`${COLLECTION}/${id}`, {
    ...values,
    updatedAt: new Date().toISOString(),
  });
  const row = await adminGetDoc(`${COLLECTION}/${id}`).catch(() => null);
  return decode({ id, ...(row ?? {}) });
}

/** Creates one real generation job. Nothing is simulated. */
export async function startAgentVideo(prompt: string, seconds = 8): Promise<AgentVideoRecord> {
  const apiKey = key();
  if (!apiKey) throw new Error(agentVideoConfigured().note);

  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      instances: [{ prompt }],
      parameters: {
        durationSeconds: seconds,
        resolution: "720p",
        aspectRatio: "16:9",
        sampleCount: 1,
        generateAudio: true,
      },
    }),
  });

  const payload = (await res.json().catch(() => null)) as
    | { id?: string; status?: string; message?: string }
    | null;

  if (!res.ok || !payload?.id) {
    throw new Error(payload?.message ?? `Video generation could not start (${res.status}).`);
  }

  const now = new Date().toISOString();
  return save(payload.id, {
    id: payload.id,
    prompt: prompt.slice(0, 2000),
    status: "generating",
    stage: "Generating",
    progress: 5,
    url: "",
    seconds,
    error: "",
    createdAt: now,
  });
}

/**
 * One bounded poll step. On completion the MP4 is downloaded and stored in this
 * platform's own storage, because the provider copy expires.
 */
export async function pollAgentVideo(id: string): Promise<AgentVideoRecord> {
  const apiKey = key();
  if (!apiKey) throw new Error(agentVideoConfigured().note);

  const existing = decode({ id, ...((await adminGetDoc(`${COLLECTION}/${id}`).catch(() => null)) ?? {}) });
  if (existing.status === "ready" || existing.status === "failed") return existing;

  const res = await fetch(`${GATEWAY}/${encodeURIComponent(id)}`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  const job = (await res.json().catch(() => null)) as
    | { status?: string; progress?: number; error?: { message?: string }; message?: string }
    | null;

  if (!res.ok || !job) {
    return save(id, {
      status: "failed",
      stage: "Failed",
      error: job?.message ?? `The provider returned ${res.status}.`,
    });
  }

  if (job.status === "failed") {
    return save(id, {
      status: "failed",
      stage: "Failed",
      error: job.error?.message ?? "The provider could not generate this video.",
    });
  }

  if (job.status !== "completed") {
    return save(id, {
      status: "generating",
      stage: "Generating",
      progress: Math.max(5, Math.min(90, Number(job.progress) || 10)),
    });
  }

  await save(id, { status: "storing", stage: "Storing", progress: 92 });

  const content = await fetch(`${GATEWAY}/${encodeURIComponent(id)}/content`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (!content.ok) {
    return save(id, {
      status: "failed",
      stage: "Failed",
      error: `The finished video could not be downloaded (${content.status}).`,
    });
  }

  const bytes = new Uint8Array(await content.arrayBuffer());
  const { uploadGeneratedFile } = await import("./studio.server");
  const stored = await uploadGeneratedFile({
    uid: "agent-lab",
    fileName: `agent-${id}.mp4`,
    contentType: "video/mp4",
    bytes,
  });

  return save(id, { status: "ready", stage: "Ready", progress: 100, url: stored.url, error: "" });
}

export async function listAgentVideos(limit = 10): Promise<AgentVideoRecord[]> {
  const rows = await adminListDocs(COLLECTION).catch(
    () => [] as Array<Record<string, unknown>>,
  );
  return rows
    .map(decode)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}
