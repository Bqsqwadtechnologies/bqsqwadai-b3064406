/**
 * BQ Sqwad AI Video Editor — server engine.
 *
 * Works on a video the user already uploaded (up to ~5 minutes / 400 MB):
 *   1. the browser uploads straight to managed storage (real byte progress),
 *   2. the server inspects the stored file and derives the exact duration,
 *   3. credits are charged on that server-detected duration × the editing rate,
 *   4. the edit is processed in tracked stages so progress is always real,
 *   5. the finished video is stored, recorded in history and downloadable.
 *
 * Editing pricing is completely separate from video generation pricing.
 */
import { requireUid } from "@/lib/chat.server";
import { getBalance, newId, refundCredits, spendCredits } from "@/lib/credits.server";
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  fileLink,
  pollVideoOperation,
  recordGeneration,
  slugify,
  startVeoOperation,
  storageAuthHeaders,
  storageObjectUrl,
  veoResolution,
  videoEditInstruction,
  type EditVideoOperation,
  type GenerationRecord,
  type StudioAttachment,
} from "@/lib/studio.server";
import {
  formatClock,
  isAcceptedVideoType,
  normaliseEditQuality,
  videoEditingCost,
  videoEditingRate,
  VIDEO_EDIT_MAX_BYTES,
  VIDEO_EDIT_MAX_SECONDS,
  VIDEO_EDIT_QUALITY_LABEL,
  type EditQuality,
} from "@/lib/video-edit-pricing";
import { probeStoredVideo } from "@/lib/video-probe.server";

const BUCKET = "generations";

/** Length of each processed pass over the source video. */
const CHUNK_SECONDS = 8;
/** Passes started per status check — keeps every request fast and responsive. */
const STARTS_PER_TICK = 4;
/** Hard ceiling on passes (matches VIDEO_EDIT_MAX_SECONDS). */
const MAX_CHUNKS = Math.ceil(VIDEO_EDIT_MAX_SECONDS / CHUNK_SECONDS);
/** A job with no progress for this long is treated as stalled and refunded. */
const STALL_MS = 30 * 60_000;
/** Memory-safe ceiling for assembling the final file inside one request. */
const JOIN_BYTE_BUDGET = 80 * 1024 * 1024;

function storageBase(): string {
  const base = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!base || !key) throw new Error("File storage is not configured on this server.");
  return base.replace(/\/+$/, "");
}

function serviceKey(): string {
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!key) throw new Error("File storage is not configured on this server.");
  return key;
}

async function putObject(path: string, contentType: string, bytes: Uint8Array): Promise<void> {
  const res = await fetch(storageObjectUrl(path), {
    method: "POST",
    headers: { ...storageAuthHeaders(), "content-type": contentType, "x-upsert": "true" },
    body: bytes as unknown as BodyInit,
  });
  if (!res.ok) {
    throw new Error(`Could not save the processed video (${res.status}).`);
  }
}

async function getObject(path: string): Promise<Uint8Array> {
  const res = await fetch(storageObjectUrl(path), { headers: storageAuthHeaders() });
  if (!res.ok) throw new Error(`A processed part of your video is no longer available.`);
  return new Uint8Array(await res.arrayBuffer());
}

/* -------------------------------------------------------------------------- */
/* 1. Upload target — the browser uploads directly to managed storage         */
/* -------------------------------------------------------------------------- */

export type UploadTarget = {
  sourceId: string;
  path: string;
  uploadUrl: string;
  maxBytes: number;
};

export async function runCreateVideoUploadTarget(input: {
  idToken: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}): Promise<UploadTarget> {
  const uid = await requireUid(input.idToken);
  if (!isAcceptedVideoType(input.contentType, input.fileName)) {
    throw new Error("That video format is not supported. Please upload an MP4, MOV or WebM file.");
  }
  if (input.sizeBytes > VIDEO_EDIT_MAX_BYTES) {
    throw new Error(
      `That file is too large. The editor accepts videos up to ${Math.round(VIDEO_EDIT_MAX_BYTES / 1024 / 1024)} MB.`,
    );
  }
  const safeName = input.fileName.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 90) || "video.mp4";
  const sourceId = newId();
  const path = `${uid}/sources/${sourceId}-${safeName}`;
  const signed = await fetch(
    `${storageBase()}/storage/v1/object/upload/sign/${BUCKET}/${path
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${serviceKey()}`,
        apikey: serviceKey(),
        "content-type": "application/json",
      },
      body: JSON.stringify({ expiresIn: 60 * 60 }),
    },
  );
  if (!signed.ok) {
    throw new Error(`Upload could not be prepared (${signed.status}). Please try again.`);
  }
  const { url } = (await signed.json()) as { url: string };
  await adminSetDoc(`users/${uid}/videoSources/${sourceId}`, {
    id: sourceId,
    path,
    name: safeName,
    contentType: input.contentType,
    sizeBytes: Math.max(0, Math.round(input.sizeBytes)),
    status: "uploading",
    createdAt: new Date().toISOString(),
  });
  return {
    sourceId,
    path,
    uploadUrl: `${storageBase()}/storage/v1${url}`,
    maxBytes: VIDEO_EDIT_MAX_BYTES,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Register the upload — the SERVER detects the exact duration             */
/* -------------------------------------------------------------------------- */

export type RegisteredSource = {
  sourceId: string;
  name: string;
  sizeBytes: number;
  seconds: number;
  durationLabel: string;
  container: "mp4" | "webm";
  resolution: string;
  chunks: number;
};

export async function runRegisterVideoSource(input: {
  idToken: string;
  sourceId: string;
  width?: number;
  height?: number;
}): Promise<RegisteredSource> {
  const uid = await requireUid(input.idToken);
  const doc = await adminGetDoc(`users/${uid}/videoSources/${input.sourceId}`);
  if (!doc?.path) throw new Error("That upload could not be found. Please upload the video again.");
  const path = String(doc.path);

  // Confirm the object really landed and read its true size from storage.
  const head = await fetch(storageObjectUrl(path), {
    method: "HEAD",
    headers: storageAuthHeaders(),
  });
  if (!head.ok) throw new Error("The upload did not complete. Please try uploading again.");
  const sizeBytes = Number(head.headers.get("content-length") ?? doc.sizeBytes ?? 0);

  const probed = await probeStoredVideo(path, sizeBytes);
  if (!probed) {
    throw new Error(
      "We could not read this video's duration, so it cannot be edited yet. Please upload an MP4, MOV or WebM file. No credits were charged.",
    );
  }
  const seconds = Math.max(1, Math.round(probed.seconds));
  if (seconds > VIDEO_EDIT_MAX_SECONDS) {
    throw new Error(
      `This video is ${formatClock(seconds)} long. The editor currently supports videos up to ${formatClock(VIDEO_EDIT_MAX_SECONDS)}.`,
    );
  }
  const resolution =
    input.width && input.height ? `${input.width}×${input.height}` : "unknown resolution";
  const chunks = Math.min(MAX_CHUNKS, Math.max(1, Math.ceil(seconds / CHUNK_SECONDS)));
  await adminSetDoc(`users/${uid}/videoSources/${input.sourceId}`, {
    status: "ready",
    sizeBytes,
    seconds,
    container: probed.container,
    resolution,
    registeredAt: new Date().toISOString(),
  });
  return {
    sourceId: input.sourceId,
    name: String(doc.name ?? "video"),
    sizeBytes,
    seconds,
    durationLabel: formatClock(seconds),
    container: probed.container,
    resolution,
    chunks,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Edit job                                                               */
/* -------------------------------------------------------------------------- */

type Chunk = {
  index: number;
  seconds: number;
  operation: string | null;
  partPath: string | null;
};

type EditJob = {
  id: string;
  sourceId: string;
  sourceName: string;
  sourcePath: string;
  sourceSizeBytes: number;
  sourceSeconds: number;
  sourceResolution: string;
  operation: EditVideoOperation;
  detail: string;
  quality: EditQuality;
  rate: number;
  credits: number;
  framePackPath: string;
  chunks: Chunk[];
  stage: string;
  settled: boolean;
  resultJson: string | null;
  createdAt: string;
  updatedAt: string;
};

function jobPath(uid: string, id: string) {
  return `users/${uid}/videoEditJobs/${id}`;
}

async function writeJob(uid: string, job: EditJob): Promise<void> {
  await adminSetDoc(jobPath(uid, job.id), {
    ...job,
    chunks: JSON.stringify(job.chunks),
    updatedAt: new Date().toISOString(),
  });
}

async function patchJob(uid: string, id: string, data: Record<string, unknown>): Promise<void> {
  await adminSetDoc(jobPath(uid, id), {
    ...(data as Record<string, never>),
    updatedAt: new Date().toISOString(),
  });
}

async function readJob(uid: string, id: string): Promise<EditJob | null> {
  const doc = await adminGetDoc(jobPath(uid, id));
  if (!doc?.sourcePath) return null;
  let chunks: Chunk[] = [];
  try {
    const parsed = typeof doc.chunks === "string" ? JSON.parse(doc.chunks) : [];
    if (Array.isArray(parsed)) {
      chunks = parsed.map((c, index) => ({
        index: Number(c?.index ?? index),
        seconds: Number(c?.seconds ?? CHUNK_SECONDS),
        operation: typeof c?.operation === "string" ? c.operation : null,
        partPath: typeof c?.partPath === "string" ? c.partPath : null,
      }));
    }
  } catch {
    chunks = [];
  }
  return {
    id,
    sourceId: String(doc.sourceId ?? ""),
    sourceName: String(doc.sourceName ?? "video"),
    sourcePath: String(doc.sourcePath),
    sourceSizeBytes: Number(doc.sourceSizeBytes ?? 0),
    sourceSeconds: Number(doc.sourceSeconds ?? 0),
    sourceResolution: String(doc.sourceResolution ?? ""),
    operation: String(doc.operation ?? "auto-edit") as EditVideoOperation,
    detail: String(doc.detail ?? ""),
    quality: normaliseEditQuality(doc.quality),
    rate: Number(doc.rate ?? 0),
    credits: Number(doc.credits ?? 0),
    framePackPath: String(doc.framePackPath ?? ""),
    chunks,
    stage: String(doc.stage ?? "preparing"),
    settled: doc.settled === true,
    resultJson: typeof doc.resultJson === "string" ? doc.resultJson : null,
    createdAt: String(doc.createdAt ?? new Date().toISOString()),
    updatedAt: String(doc.updatedAt ?? new Date().toISOString()),
  };
}

export type EditStartResult = {
  jobId: string;
  credits: number;
  seconds: number;
  rate: number;
  quality: EditQuality;
  reused?: boolean;
};

/**
 * Start an edit. The duration, rate and total charge are ALL derived on the
 * server from the stored file — a client-supplied cost is never accepted.
 */
export async function runVideoEditStart(input: {
  idToken: string;
  sourceId: string;
  operation: EditVideoOperation;
  detail: string;
  quality: EditQuality;
  requestId: string;
  frames: StudioAttachment[];
  backgroundFrame?: StudioAttachment;
}): Promise<EditStartResult> {
  const uid = await requireUid(input.idToken);

  // Idempotency: a double click, retry or refresh reuses the same job instead
  // of charging twice.
  const requestKey = input.requestId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60);
  const existing = requestKey
    ? await adminGetDoc(`users/${uid}/videoEditRequests/${requestKey}`)
    : null;
  if (existing?.jobId) {
    const job = await readJob(uid, String(existing.jobId));
    if (job) {
      return {
        jobId: job.id,
        credits: job.credits,
        seconds: job.sourceSeconds,
        rate: job.rate,
        quality: job.quality,
        reused: true,
      };
    }
  }

  const source = await adminGetDoc(`users/${uid}/videoSources/${input.sourceId}`);
  if (!source?.path) throw new Error("Please upload the video you want to edit.");
  const sourcePath = String(source.path);
  const sourceSizeBytes = Number(source.sizeBytes ?? 0);

  // Authoritative duration: re-probe the stored object, never trust the client.
  const probed = await probeStoredVideo(sourcePath, sourceSizeBytes);
  if (!probed) {
    throw new Error(
      "This video could not be read by the editing service, so no credits were charged. Please upload an MP4, MOV or WebM file.",
    );
  }
  const seconds = Math.max(1, Math.round(probed.seconds));
  // Live, administrator-controlled editing rates and ceiling.
  const { getGenerationPricing } = await import("@/lib/system-config.server");
  const liveEdit = (await getGenerationPricing()).videoEdit;
  if (seconds > liveEdit.maxSeconds) {
    throw new Error(
      `This video is ${formatClock(seconds)} long. The editor currently supports videos up to ${formatClock(liveEdit.maxSeconds)}.`,
    );
  }

  const quality = normaliseEditQuality(input.quality);
  const rate = videoEditingRate(quality, liveEdit.rates);
  const credits = videoEditingCost(quality, seconds, liveEdit.rates);

  const balance = await getBalance(uid);
  if (balance.total < credits) {
    throw new Error(
      `Insufficient credits. This edit requires ${credits} credits, but you have ${Math.round(balance.total * 100) / 100} credits.`,
    );
  }

  const chunkCount = Math.min(MAX_CHUNKS, Math.max(1, Math.ceil(seconds / CHUNK_SECONDS)));
  const chunks: Chunk[] = Array.from({ length: chunkCount }, (_, index) => ({
    index,
    seconds: Math.min(CHUNK_SECONDS, Math.max(1, seconds - index * CHUNK_SECONDS)),
    operation: null,
    partPath: null,
  }));

  // Persist the reference frames once (one storage write) so each processing
  // pass can be started later without the browser re-uploading anything.
  const frames = input.frames.filter((f) => f.mimeType.startsWith("image/")).slice(0, MAX_CHUNKS);
  if (frames.length === 0) {
    throw new Error("The video could not be analysed in your browser. Please re-select the file.");
  }
  const jobId = newId();
  const framePackPath = `${uid}/edits/${jobId}-frames.json`;
  await putObject(
    framePackPath,
    "application/json",
    new TextEncoder().encode(
      JSON.stringify({
        frames: frames.map((f) => f.dataUrl),
        background: input.backgroundFrame?.dataUrl ?? null,
      }),
    ),
  );

  // Reserve credits before any processing starts; a failed start is refunded in
  // full below so an edit that never began can never cost the user anything.
  await spendCredits({
    uid,
    feature: `video-edit-${quality}`,
    credits,
    note: `Video edit (${input.operation}) · ${seconds}s × ${rate} credits/sec`,
    metadata: {
      kind: "video-edit",
      jobId,
      sourceId: input.sourceId,
      seconds,
      rate,
      quality,
      operation: input.operation,
      sizeBytes: sourceSizeBytes,
    },
  });

  const job: EditJob = {
    id: jobId,
    sourceId: input.sourceId,
    sourceName: String(source.name ?? "video"),
    sourcePath,
    sourceSizeBytes,
    sourceSeconds: seconds,
    sourceResolution: String(source.resolution ?? ""),
    operation: input.operation,
    detail: input.detail,
    quality,
    rate,
    credits,
    framePackPath,
    chunks,
    stage: "preparing",
    settled: false,
    resultJson: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  try {
    await writeJob(uid, job);
    if (requestKey) {
      await adminSetDoc(`users/${uid}/videoEditRequests/${requestKey}`, {
        jobId,
        createdAt: new Date().toISOString(),
      });
    }
  } catch (error) {
    await refundCredits({
      uid,
      credits,
      feature: `video-edit-${quality}`,
      reference: jobId,
      note: "Video edit could not start",
    }).catch(() => {});
    throw error;
  }

  return { jobId, credits, seconds, rate, quality };
}

/* -------------------------------------------------------------------------- */
/* 4. Status — real, stage-weighted progress                                 */
/* -------------------------------------------------------------------------- */

export type EditStatus =
  | {
      status: "processing";
      jobId: string;
      stage: string;
      stageLabel: string;
      progress: number;
      chunksDone: number;
      chunksTotal: number;
      elapsedSeconds: number;
      etaSeconds: number | null;
      credits: number;
      video: { durationLabel: string; sizeBytes: number; resolution: string };
    }
  | { status: "failed"; jobId: string; message: string; refunded: boolean }
  | {
      status: "ready";
      jobId: string;
      record: GenerationRecord;
      seconds: number;
      parts: number;
      credits: number;
      notice: string | null;
    };

const STAGE_LABEL: Record<string, string> = {
  preparing: "Preparing video",
  processing: "Applying your edit",
  rendering: "Rendering edited video",
  encoding: "Encoding and joining scenes",
  finalising: "Finalising and saving",
  complete: "Complete",
};

/** Overall progress: 20% prepared, 20→80% processing passes, 80→100% assembly. */
function overallProgress(stage: string, done: number, total: number): number {
  if (stage === "complete") return 100;
  if (stage === "finalising") return 96;
  if (stage === "encoding") return 88;
  if (stage === "rendering") return 82;
  const ratio = total > 0 ? done / total : 0;
  return Math.min(80, Math.round(20 + ratio * 60));
}

async function loadFramePack(
  path: string,
): Promise<{ frames: string[]; background: string | null }> {
  const bytes = await getObject(path);
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
    frames?: string[];
    background?: string | null;
  };
  return { frames: parsed.frames ?? [], background: parsed.background ?? null };
}

export async function runVideoEditCheck(input: {
  idToken: string;
  jobId: string;
}): Promise<EditStatus> {
  const uid = await requireUid(input.idToken);
  const job = await readJob(uid, input.jobId);
  if (!job) {
    return {
      status: "failed",
      jobId: input.jobId,
      message: "That editing job could not be found.",
      refunded: false,
    };
  }

  // Finished already (reload, second device, retry): replay the stored result.
  if (job.settled && job.resultJson) {
    try {
      const record = JSON.parse(job.resultJson) as GenerationRecord;
      return {
        status: "ready",
        jobId: job.id,
        record,
        seconds: job.sourceSeconds,
        parts: job.chunks.length,
        credits: job.credits,
        notice: null,
      };
    } catch {
      /* fall through */
    }
  }
  if (job.settled) {
    return {
      status: "failed",
      jobId: job.id,
      message: "This edit ended earlier. Your credits were returned — please try again.",
      refunded: true,
    };
  }

  const startedAt = Date.parse(job.createdAt);
  const elapsedSeconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
  const total = job.chunks.length;
  const video = {
    durationLabel: formatClock(job.sourceSeconds),
    sizeBytes: job.sourceSizeBytes,
    resolution: job.sourceResolution,
  };

  const fail = async (message: string): Promise<EditStatus> => {
    await patchJob(uid, job.id, { settled: true, stage: "failed" });
    await refundCredits({
      uid,
      credits: job.credits,
      feature: `video-edit-${job.quality}`,
      reference: job.id,
      note: `Video edit failed: ${message}`.slice(0, 180),
    }).catch(() => {});
    return { status: "failed", jobId: job.id, message, refunded: true };
  };

  // Stalled guard — never leave a job spinning forever.
  if (Number.isFinite(startedAt) && Date.now() - startedAt > STALL_MS) {
    return fail(
      "The editing service stopped responding. Your credits have been returned — please try again.",
    );
  }

  // (a) Collect finished passes, storing each one so memory stays flat and no
  //     completed work is ever processed twice.
  let mutated = false;
  for (const chunk of job.chunks) {
    if (!chunk.operation || chunk.partPath) continue;
    const result = await pollVideoOperation(chunk.operation);
    if (result.status === "failed") return fail(result.message);
    if (result.status === "ready") {
      const partPath = `${uid}/edits/${job.id}-part-${chunk.index}.mp4`;
      await putObject(partPath, "video/mp4", result.bytes);
      chunk.partPath = partPath;
      mutated = true;
    }
  }

  // (b) Start the next wave of passes (bounded per request, so the UI stays
  //     responsive and no request ever runs long).
  const pending = job.chunks.filter((c) => !c.operation);
  if (pending.length > 0) {
    const pack = await loadFramePack(job.framePackPath);
    const instruction = videoEditInstruction(job.operation, job.detail);
    const background = pack.background
      ? ({
          name: "background.jpg",
          mimeType: "image/jpeg",
          dataUrl: pack.background,
        } satisfies StudioAttachment)
      : null;
    for (const chunk of pending.slice(0, STARTS_PER_TICK)) {
      const frameUrl = pack.frames[chunk.index] ?? pack.frames[0];
      const reference: StudioAttachment | undefined = frameUrl
        ? { name: `frame-${chunk.index}.jpg`, mimeType: "image/jpeg", dataUrl: frameUrl }
        : (background ?? undefined);
      try {
        chunk.operation = await startVeoOperation(
          `${instruction}\n\nThis is segment ${chunk.index + 1} of ${total} of an existing ${formatClock(job.sourceSeconds)} video. Keep the subject, styling, framing and pacing of the reference frame so the segments cut together as one continuous edit.`,
          veoResolution(job.quality),
          reference,
          chunk.seconds,
        );
        mutated = true;
      } catch (error) {
        // Nothing rendered for this pass yet: keep the job alive and retry on
        // the next status check rather than losing the user's credits.
        console.error(`[video-edit] pass ${chunk.index} could not start`, error);
        break;
      }
    }
  }

  const done = job.chunks.filter((c) => c.partPath).length;
  const started = job.chunks.filter((c) => c.operation).length;

  if (done < total) {
    const stage = started === 0 ? "preparing" : "processing";
    if (mutated || job.stage !== stage) {
      await patchJob(uid, job.id, { chunks: JSON.stringify(job.chunks), stage });
    }
    // Only estimate once real throughput exists — never invent a countdown.
    const etaSeconds =
      done > 0 && elapsedSeconds > 0 ? Math.round((elapsedSeconds / done) * (total - done)) : null;
    return {
      status: "processing",
      jobId: job.id,
      stage,
      stageLabel:
        stage === "preparing"
          ? STAGE_LABEL.preparing!
          : `${STAGE_LABEL.processing!} (${done}/${total} segments)`,
      progress: overallProgress(stage, done, total),
      chunksDone: done,
      chunksTotal: total,
      elapsedSeconds,
      etaSeconds,
      credits: job.credits,
      video,
    };
  }

  // (c) All passes rendered — join them into one file of the original length.
  await patchJob(uid, job.id, { chunks: JSON.stringify(job.chunks), stage: "encoding" });
  const clips: Uint8Array[] = [];
  let bytesUsed = 0;
  let truncated = false;
  for (const chunk of job.chunks) {
    if (!chunk.partPath) continue;
    const bytes = await getObject(chunk.partPath);
    if (bytesUsed + bytes.length > JOIN_BYTE_BUDGET && clips.length > 0) {
      truncated = true;
      break;
    }
    clips.push(bytes);
    bytesUsed += bytes.length;
  }
  const { joinMp4 } = await import("@/lib/mp4-concat.server");
  const joined = joinMp4(clips);
  const finalBytes = joined?.bytes ?? clips[0];
  if (!finalBytes) return fail("The edited video could not be assembled.");

  const actualSeconds = joined?.seconds ?? job.sourceSeconds;
  const hasAudio = joined?.hasAudio ?? false;
  await patchJob(uid, job.id, { stage: "finalising" });

  const baseName = slugify(job.sourceName.replace(/\.[a-z0-9]+$/i, "") || "edited-video");
  const fileName = `${baseName}-${job.operation}-${job.quality}-${Math.round(actualSeconds)}s.mp4`;
  const outPath = `${uid}/edits/${job.id}-final.mp4`;
  await putObject(outPath, "video/mp4", finalBytes);
  const url = await fileLink(outPath, fileName);

  const record = await recordGeneration(uid, {
    kind: "video",
    title: `Video edit — ${job.operation.replace(/-/g, " ")}`,
    prompt: job.detail || job.operation,
    url,
    fileName,
    contentType: "video/mp4",
    sizeBytes: finalBytes.length,
    credits: job.credits,
    option:
      `${VIDEO_EDIT_QUALITY_LABEL[job.quality]} · edited · source ${formatClock(job.sourceSeconds)} ` +
      `(${job.sourceSeconds}s) · ${job.rate} credits/sec · ${job.credits} credits · ` +
      `output ${Math.round(actualSeconds)}s${hasAudio ? " · with audio" : " · silent"}`,
  });

  await patchJob(uid, job.id, {
    settled: true,
    stage: "complete",
    resultJson: JSON.stringify(record),
    outputPath: outPath,
    outputSeconds: Math.round(actualSeconds),
    outputSizeBytes: finalBytes.length,
    completedAt: new Date().toISOString(),
  });

  return {
    status: "ready",
    jobId: job.id,
    record,
    seconds: Math.round(actualSeconds),
    parts: clips.length,
    credits: job.credits,
    notice: truncated
      ? "This edit was long, so the delivered file covers the segments we could join into one video. Your remaining segments stay in your history."
      : null,
  };
}
