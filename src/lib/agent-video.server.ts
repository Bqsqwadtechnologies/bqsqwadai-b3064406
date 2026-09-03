/**
 * BQ SQWAD AI — OWN VIDEO MODEL
 *
 * Private model runtime.
 *
 * NO Lovable AI
 * NO Google Veo
 * NO HeyGen
 *
 * The video model is hosted by BQ Sqwad AI and is accessed
 * only from the server.
 */

import {
  adminGetDoc,
  adminListDocs,
  adminSetDoc,
} from "./firebase-admin.server";

const COLLECTION = "agentVideos";

/*
 * This must point to YOUR OWN model server.
 *
 * Example:
 * BQ_SQWAD_VIDEO_MODEL_URL=http://127.0.0.1:8000
 *
 * The model server should expose:
 *
 * POST /generate
 * GET  /jobs/:id
 * GET  /jobs/:id/video
 */
const MODEL_URL = (
  process.env.BQ_SQWAD_VIDEO_MODEL_URL ?? ""
).trim();

export type AgentVideoRecord = {
  id: string;
  prompt: string;
  status:
    | "queued"
    | "generating"
    | "storing"
    | "ready"
    | "failed";
  stage: string;
  progress: number;
  url: string;
  seconds: number;
  error: string;
  createdAt: string;
  updatedAt: string;
};

function modelConfigured(): boolean {
  return MODEL_URL.length > 0;
}

export function agentVideoConfigured() {
  return {
    available: modelConfigured(),
    note: modelConfigured()
      ? "BQ Sqwad AI own video model is connected."
      : "BQ Sqwad AI own video model is not connected.",
  };
}

function decode(
  row: Record<string, unknown>,
): AgentVideoRecord {
  const status = String(
    row.status ?? "queued",
  ) as AgentVideoRecord["status"];

  return {
    id: String(row.id ?? ""),
    prompt: String(row.prompt ?? ""),

    status: [
      "queued",
      "generating",
      "storing",
      "ready",
      "failed",
    ].includes(status)
      ? status
      : "queued",

    stage: String(row.stage ?? ""),

    progress: Math.max(
      0,
      Math.min(
        100,
        Number(row.progress) || 0,
      ),
    ),

    url: String(row.url ?? ""),
    seconds: Number(row.seconds) || 0,
    error: String(row.error ?? ""),
    createdAt: String(row.createdAt ?? ""),
    updatedAt: String(row.updatedAt ?? ""),
  };
}

async function save(
  id: string,
  values: Record<string, unknown>,
) {
  await adminSetDoc(
    `${COLLECTION}/${id}`,
    {
      ...values,
      updatedAt:
        new Date().toISOString(),
    },
  );

  const row =
    await adminGetDoc(
      `${COLLECTION}/${id}`,
    ).catch(() => null);

  return decode({
    id,
    ...(row ?? {}),
  });
}

/**
 * Generate a video using ONLY the BQ Sqwad AI
 * self-hosted model.
 */
export async function startAgentVideo(
  prompt: string,
  seconds = 8,
) {
  if (!modelConfigured()) {
    throw new Error(
      "BQ Sqwad AI own video model is not connected. Configure BQ_SQWAD_VIDEO_MODEL_URL.",
    );
  }

  const cleanPrompt =
    prompt.trim();

  if (!cleanPrompt) {
    throw new Error(
      "Video prompt is required.",
    );
  }

  const duration = Math.max(
    1,
    Math.min(
      60,
      Math.floor(seconds),
    ),
  );

  const response =
    await fetch(
      `${MODEL_URL}/generate`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          prompt:
            cleanPrompt.slice(
              0,
              4000,
            ),

          durationSeconds:
            duration,

          /*
           * Tell our model that this is
           * an Agent-training generation.
           */
          source:
            "bq-sqwad-ai-agent",

          trainingMode:
            true,
        }),
      },
    );

  const text =
    await response.text();

  let result: {
    id?: string;
    error?: string;
  } = {};

  try {
    result =
      text
        ? JSON.parse(text)
        : {};
  } catch {
    result = {};
  }

  if (
    !response.ok ||
    !result.id
  ) {
    throw new Error(
      result.error ??
        `BQ Sqwad video model returned HTTP ${response.status}.`,
    );
  }

  const now =
    new Date().toISOString();

  return save(
    result.id,
    {
      id: result.id,

      prompt:
        cleanPrompt.slice(
          0,
          4000,
        ),

      status:
        "generating",

      stage:
        "Generating with BQ Sqwad AI own video model",

      progress:
        5,

      url:
        "",

      seconds:
        duration,

      error:
        "",

      createdAt:
        now,
    },
  );
}

/**
 * Check our own model's generation job.
 */
export async function pollAgentVideo(
  id: string,
) {
  if (!modelConfigured()) {
    throw new Error(
      "BQ Sqwad AI own video model is not connected.",
    );
  }

  const existing =
    decode({
      id,
      ...(
        (await adminGetDoc(
          `${COLLECTION}/${id}`,
        ).catch(() => null)) ??
        {}
      ),
    });

  if (
    existing.status ===
      "ready" ||
    existing.status ===
      "failed"
  ) {
    return existing;
  }

  const response =
    await fetch(
      `${MODEL_URL}/jobs/${encodeURIComponent(id)}`,
    );

  const text =
    await response.text();

  let job: {
    status?: string;
    progress?: number;
    error?: string;
  } = {};

  try {
    job =
      text
        ? JSON.parse(text)
        : {};
  } catch {
    job = {};
  }

  if (!response.ok) {
    return save(
      id,
      {
        status:
          "failed",

        stage:
          "Model error",

        error:
          job.error ??
          `BQ Sqwad model returned HTTP ${response.status}.`,
      },
    );
  }

  if (
    job.status ===
      "failed"
  ) {
    return save(
      id,
      {
        status:
          "failed",

        stage:
          "Generation failed",

        error:
          job.error ??
          "BQ Sqwad video model failed to generate the video.",
      },
    );
  }

  if (
    job.status !==
    "completed"
  ) {
    return save(
      id,
      {
        status:
          "generating",

        stage:
          "Generating with BQ Sqwad AI own video model",

        progress:
          Math.max(
            5,
            Math.min(
              90,
              Number(
                job.progress,
              ) || 10,
            ),
          ),
      },
    );
  }

  /*
   * Download the finished video
   * from OUR model server.
   */
  const video =
    await fetch(
      `${MODEL_URL}/jobs/${encodeURIComponent(id)}/video`,
    );

  if (!video.ok) {
    return save(
      id,
      {
        status:
          "failed",

        stage:
          "Video storage failed",

        error:
          "BQ Sqwad own model completed the generation but the video could not be retrieved.",
      },
    );
  }

  await save(
    id,
    {
      status:
        "storing",

      stage:
        "Storing BQ Sqwad AI video",

      progress:
        92,
    },
  );

  const bytes =
    new Uint8Array(
      await video.arrayBuffer(),
    );

  const {
    uploadGeneratedFile,
  } = await import(
    "./studio.server"
  );

  const stored =
    await uploadGeneratedFile({
      uid:
        "bq-sqwad-agent",

      fileName:
        `bq-sqwad-${id}.mp4`,

      contentType:
        "video/mp4",

      bytes,
    });

  return save(
    id,
    {
      status:
        "ready",

      stage:
        "Ready",

      progress:
        100,

      url:
        stored.url,

      error:
        "",
    },
  );
}

export async function listAgentVideos(
  limit = 50,
) {
  const rows =
    await adminListDocs(
      COLLECTION,
    ).catch(
      () =>
        [] as Array<
          Record<string, unknown>
        >,
    );

  return rows
    .map(decode)
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(
          a.createdAt,
        ),
    )
    .slice(
      0,
      limit,
    );
}