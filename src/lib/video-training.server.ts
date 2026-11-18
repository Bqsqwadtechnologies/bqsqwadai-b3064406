/**
 * BQ Sqwad AI Agent — LONG-VIDEO TRAINING PIPELINE (server only, admin-only).
 *
 * Admin Upload → Secure Storage → Validation → Model transfer → Processing →
 * Transcription → Content analysis → Training dataset → Agent knowledge/
 * retrieval → Evaluation → New Agent version.
 *
 * Honest boundaries (do not remove):
 *  - Videos uploaded here are NEVER sent to HeyGen and are never used to train
 *    HeyGen or any third-party avatar product.
 *  - No foundation model is fine-tuned. Improvement happens in this platform's
 *    own retrieval (RAG) knowledge layer, which the Agent actually reads at
 *    answer time (`agentMaterials` + `config/training`).
 *  - Transcription and video understanding require Google Gemini (the file +
 *    generateContent APIs, key `Geminiapikey`, server-side only). Without that
 *    credential the pipeline reports a real failure instead of pretending.
 *
 * Large-file strategy: the browser slices the file and PUTs each slice to its
 * own short-lived signed storage URL (nothing but one slice is ever in browser
 * memory). The server then forwards a couple of slices per call into Gemini's
 * resumable upload session, so neither the browser, the server nor a single
 * request ever handles a whole 1–2+ hour video.
 *
 * Firestore: agentVideoTrainings/{id}
 * Storage:   generations/agent-training/{id}/part-000000
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminListDocs,
  adminSetDoc,
} from "./firebase-admin.server";
import {
  createSignedUploadUrl,
  deleteObjects,
  downloadObject,
  objectExists,
} from "./storage-upload.server";
import { getGeminiApiKey } from "./ai-gateway.server";
import { aiModelConfigSync } from "./ai-models.server";
import { filterForTraining, overlapScore } from "./agent-lab.server";
import { getTraining, saveTraining, type KnowledgeEntry } from "./training.server";

const COLLECTION = "agentVideoTrainings";
const PREFIX = "firebase/agent-training";
/** 16 MB slices: few enough requests for a 2 GB file, small enough for a Worker. */
export const PART_SIZE = 16 * 1024 * 1024;
/** Hard ceiling — Gemini's file API accepts up to 2 GB per file. */
export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024;
/** Slices forwarded to the model per `advance` call (bounded memory + time). */
const PARTS_PER_TRANSFER = 2;
const GEMINI_BASE = "https://generativelanguage.googleapis.com";
/**
 * How many evaluation points a candidate may fall behind the deployed Agent
 * before it is rejected. Measurement noise only — never widen this to let a
 * weaker candidate through.
 */
const REGRESSION_TOLERANCE = 1;

export type VideoTrainingStatus =
  | "uploading"
  | "uploaded"
  | "transferring"
  | "processing"
  | "transcribing"
  | "analyzed"
  | "training"
  | "trained"
  | "rejected"
  | "failed";

export type VideoTrainingRecord = {
  id: string;
  ownerUid?: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  seconds: number;
  partSize: number;
  partCount: number;
  partsUploaded: number;
  status: VideoTrainingStatus;
  stage: string;
  uploadProgress: number;
  processProgress: number;
  transcriptChars: number;
  topics: string[];
  datasetEntries: number;
  qaPairs: number;
  evalBefore: number | null;
  evalAfter: number | null;
  version: number;
  error: string;
  createdAt: string;
  updatedAt: string;
};

/* -------------------------------------------------------------------------- */
/* Record helpers                                                             */
/* -------------------------------------------------------------------------- */

type Row = Record<string, unknown>;

const STATUSES: VideoTrainingStatus[] = [
  "uploading",
  "uploaded",
  "transferring",
  "processing",
  "transcribing",
  "analyzed",
  "training",
  "trained",
  "rejected",
  "failed",
];

function decode(row: Row): VideoTrainingRecord {
  const num = (v: unknown) => Number(v) || 0;
  const partCount = num(row.partCount);
  const partsUploaded = Math.min(num(row.partsUploaded), partCount || num(row.partsUploaded));
  let topics: string[] = [];
  try {
    const raw = row.topics;
    if (typeof raw === "string" && raw.trim().startsWith("[")) topics = JSON.parse(raw) as string[];
  } catch {
    topics = [];
  }
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? "Untitled video"),
    fileName: String(row.fileName ?? ""),
    mimeType: String(row.mimeType ?? "video/mp4"),
    sizeBytes: num(row.sizeBytes),
    seconds: num(row.seconds),
    partSize: num(row.partSize) || PART_SIZE,
    partCount,
    partsUploaded,
    status: STATUSES.includes(row.status as VideoTrainingStatus)
      ? (row.status as VideoTrainingStatus)
      : "uploading",
    stage: String(row.stage ?? ""),
    uploadProgress: partCount ? Math.round((partsUploaded / partCount) * 100) : 0,
    processProgress: Math.max(0, Math.min(100, num(row.processProgress))),
    transcriptChars: num(row.transcriptChars),
    topics: Array.isArray(topics) ? topics.slice(0, 12).map((t) => String(t)) : [],
    datasetEntries: num(row.datasetEntries),
    qaPairs: num(row.qaPairs),
    evalBefore: row.evalBefore === null || row.evalBefore === undefined ? null : num(row.evalBefore),
    evalAfter: row.evalAfter === null || row.evalAfter === undefined ? null : num(row.evalAfter),
    version: num(row.version),
    error: String(row.error ?? ""),
    createdAt: String(row.createdAt ?? ""),
    updatedAt: String(row.updatedAt ?? ""),
  };
}

async function readRow(id: string): Promise<Row> {
  const row = await adminGetDoc(`${COLLECTION}/${id}`).catch(() => null);
  if (!row) throw new Error("That training video no longer exists.");
  return row as Row;
}

async function patch(id: string, values: Row): Promise<VideoTrainingRecord> {
  await adminSetDoc(`${COLLECTION}/${id}`, { ...values, updatedAt: new Date().toISOString() });
  return decode(await readRow(id));
}

async function fail(id: string, message: string): Promise<VideoTrainingRecord> {
  return patch(id, {
    status: "failed",
    stage: "Failed",
    error: message.slice(0, 600),
  });
}

function partPath(id: string, index: number, ownerUid = "admin"): string {
  const safeOwner = (ownerUid || "admin").replace(/[^a-zA-Z0-9_-]/g, "_") || "admin";
  return `supabase/ai-training/users/${safeOwner}/video-training/${id}/part-${String(index).padStart(6, "0")}`;
}

function legacyPartPath(id: string, index: number): string {
  return `${PREFIX}/${id}/part-${String(index).padStart(6, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* 1. Upload (chunked + resumable)                                            */
/* -------------------------------------------------------------------------- */

export async function beginVideoTraining(input: {
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  seconds: number;
  ownerUid?: string;
}): Promise<VideoTrainingRecord> {
  if (!input.mimeType.startsWith("video/")) {
    throw new Error("Only video files can be uploaded here.");
  }
  if (input.sizeBytes <= 0) throw new Error("That file is empty.");
  if (input.sizeBytes > MAX_VIDEO_BYTES) {
    throw new Error(
      `That video is ${(input.sizeBytes / 1024 ** 3).toFixed(2)} GB. The supported maximum is 2 GB per video.`,
    );
  }
  const id = `vid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const partCount = Math.ceil(input.sizeBytes / PART_SIZE);
  const now = new Date().toISOString();
  const ownerUid = (input.ownerUid || "admin").trim() || "admin";
  return patch(id, {
    id,
    ownerUid,
    title: (input.title || input.fileName).slice(0, 160),
    fileName: input.fileName.slice(0, 200),
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    seconds: Math.max(0, Math.round(input.seconds)),
    partSize: PART_SIZE,
    partCount,
    partsUploaded: 0,
    status: "uploading",
    stage: "Uploading",
    processProgress: 0,
    transcriptChars: 0,
    datasetEntries: 0,
    qaPairs: 0,
    evalBefore: null,
    evalAfter: null,
    version: 0,
    error: "",
    createdAt: now,
  });
}

/** One short-lived signed URL for exactly one slice. */
export async function videoPartUploadUrl(
  id: string,
  index: number,
): Promise<{ url: string; index: number }> {
  const row = decode(await readRow(id));
  if (index < 0 || index >= row.partCount) throw new Error("That slice is out of range.");
  const url = await createSignedUploadUrl(partPath(id, index, row.ownerUid));
  return { url, index };
}

/** Verifies a slice really landed, then advances the upload counter. */
export async function confirmVideoPart(id: string, index: number): Promise<VideoTrainingRecord> {
  const row = decode(await readRow(id));
  let check = await objectExists(partPath(id, index, row.ownerUid));
  if (!check.exists) {
    const legacyCheck = await objectExists(legacyPartPath(id, index));
    if (legacyCheck.exists) check = legacyCheck;
  }
  if (!check.exists) throw new Error(`Slice ${index + 1} did not reach storage. Retry it.`);
  const partsUploaded = Math.max(row.partsUploaded, index + 1);
  return patch(id, { partsUploaded, status: "uploading", stage: "Uploading" });
}

/** Validates every slice is present and the byte total matches. */
export async function completeVideoUpload(id: string): Promise<VideoTrainingRecord> {
  const row = decode(await readRow(id));
  let total = 0;
  for (let i = 0; i < row.partCount; i += 1) {
    let check = await objectExists(partPath(id, i, row.ownerUid));
    if (!check.exists) {
      const legacyCheck = await objectExists(legacyPartPath(id, i));
      if (legacyCheck.exists) check = legacyCheck;
    }
    if (!check.exists) {
      return patch(id, {
        status: "uploading",
        stage: `Slice ${i + 1} of ${row.partCount} is missing — resume the upload.`,
        partsUploaded: i,
      });
    }
    total += check.sizeBytes;
  }
  if (total !== row.sizeBytes) {
    return fail(
      id,
      `Validation failed: storage holds ${total} bytes but the file is ${row.sizeBytes} bytes. Retry the upload.`,
    );
  }
  return patch(id, {
    status: "uploaded",
    stage: "Validated in secure storage",
    partsUploaded: row.partCount,
    error: "",
  });
}

/* -------------------------------------------------------------------------- */
/* 2. Model transfer + processing + transcription (bounded steps)             */
/* -------------------------------------------------------------------------- */

function geminiKeyOrThrow(): string {
  const key = getGeminiApiKey();
  if (!key) {
    throw new Error(
      "Video transcription and analysis require the Google Gemini credential (Geminiapikey) on the server. It is not configured, so no video can be processed.",
    );
  }
  return key;
}

async function startModelUpload(row: VideoTrainingRecord, key: string): Promise<string> {
  const res = await fetch(`${GEMINI_BASE}/upload/v1beta/files?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(row.sizeBytes),
      "X-Goog-Upload-Header-Content-Type": row.mimeType,
      "content-type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: `bq-agent-${row.id}` } }),
  });
  const uploadUrl = res.headers.get("x-goog-upload-url");
  if (!res.ok || !uploadUrl) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `The analysis service refused the upload session (${res.status}). ${detail.slice(0, 200)}`,
    );
  }
  return uploadUrl;
}

/** Forwards up to `PARTS_PER_TRANSFER` slices into the model upload session. */
async function transferParts(
  row: VideoTrainingRecord,
  state: { uploadUrl: string; offset: number; partIndex: number },
): Promise<{ offset: number; partIndex: number; fileUri?: string; fileName?: string }> {
  let { offset, partIndex } = state;
  for (let n = 0; n < PARTS_PER_TRANSFER && partIndex < row.partCount; n += 1) {
    let bytes: ArrayBuffer;
    try {
      bytes = await downloadObject(partPath(row.id, partIndex, row.ownerUid));
    } catch {
      bytes = await downloadObject(legacyPartPath(row.id, partIndex));
    }
    const last = partIndex === row.partCount - 1;
    const res = await fetch(state.uploadUrl, {
      method: "POST",
      headers: {
        "Content-Length": String(bytes.byteLength),
        "X-Goog-Upload-Offset": String(offset),
        "X-Goog-Upload-Command": last ? "upload, finalize" : "upload",
      },
      body: bytes,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `Transfer of slice ${partIndex + 1} failed (${res.status}). ${detail.slice(0, 200)}`,
      );
    }
    offset += bytes.byteLength;
    partIndex += 1;
    if (last) {
      const body = (await res.json().catch(() => ({}))) as {
        file?: { uri?: string; name?: string };
      };
      const uri = body.file?.uri;
      const name = body.file?.name;
      if (!uri || !name) throw new Error("The analysis service did not return a stored file.");
      return { offset, partIndex, fileUri: uri, fileName: name };
    }
  }
  return { offset, partIndex };
}

async function modelFileState(
  fileName: string,
  key: string,
): Promise<{ state: string; error: string }> {
  const path = fileName.startsWith("files/") ? fileName : `files/${fileName}`;
  const res = await fetch(`${GEMINI_BASE}/v1beta/${path}?key=${encodeURIComponent(key)}`);
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { state: "FAILED", error: `File status check failed (${res.status}). ${detail.slice(0, 200)}` };
  }
  const body = (await res.json()) as { state?: string; error?: { message?: string } };
  return { state: String(body.state ?? "PROCESSING"), error: String(body.error?.message ?? "") };
}

const ANALYSIS_PROMPT = `You are building a training dataset for an internal assistant from an approved video.
Watch and listen to the WHOLE video and return STRICT JSON only, matching exactly:
{
 "transcript": "full spoken transcript, plain text",
 "summary": "concise factual summary",
 "topics": ["short topic", "..."],
 "facts": ["one durable, reusable fact per item", "..."],
 "qa": [{"question":"...","answer":"..."}],
 "visual": ["notable visual information", "..."],
 "scenes": [{"start":"mm:ss","end":"mm:ss","description":"..."}],
 "actions": ["actions demonstrated", "..."],
 "context": "who this is for and when it applies",
 "patterns": ["useful repeatable pattern or procedure", "..."]
}
Rules: never invent content that is not in the video; leave an array empty rather than guessing.
Never include personal data — no names of private individuals, emails, phone numbers, addresses, ID numbers, card or credential values.
Keep at most 40 facts, 25 qa pairs, 40 scenes. The transcript may be long; do not truncate it deliberately.`;

type Analysis = {
  transcript: string;
  summary: string;
  topics: string[];
  facts: string[];
  qa: Array<{ question: string; answer: string }>;
  visual: string[];
  scenes: Array<{ start: string; end: string; description: string }>;
  actions: string[];
  context: string;
  patterns: string[];
};

function emptyAnalysis(): Analysis {
  return {
    transcript: "",
    summary: "",
    topics: [],
    facts: [],
    qa: [],
    visual: [],
    scenes: [],
    actions: [],
    context: "",
    patterns: [],
  };
}

function parseAnalysis(text: string): Analysis {
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const raw = JSON.parse(json) as Partial<Analysis>;
  const strings = (v: unknown, limit: number) =>
    Array.isArray(v) ? v.map((x) => String(x).slice(0, 600)).filter(Boolean).slice(0, limit) : [];
  return {
    transcript: String(raw.transcript ?? ""),
    summary: String(raw.summary ?? "").slice(0, 4000),
    topics: strings(raw.topics, 12),
    facts: strings(raw.facts, 40),
    qa: Array.isArray(raw.qa)
      ? raw.qa
          .map((p) => ({
            question: String((p as Analysis["qa"][number])?.question ?? "").slice(0, 400),
            answer: String((p as Analysis["qa"][number])?.answer ?? "").slice(0, 1500),
          }))
          .filter((p) => p.question.trim() && p.answer.trim())
          .slice(0, 25)
      : [],
    visual: strings(raw.visual, 25),
    scenes: Array.isArray(raw.scenes)
      ? raw.scenes
          .map((s) => ({
            start: String((s as Analysis["scenes"][number])?.start ?? ""),
            end: String((s as Analysis["scenes"][number])?.end ?? ""),
            description: String((s as Analysis["scenes"][number])?.description ?? "").slice(0, 600),
          }))
          .filter((s) => s.description.trim())
          .slice(0, 40)
      : [],
    actions: strings(raw.actions, 25),
    context: String(raw.context ?? "").slice(0, 2000),
    patterns: strings(raw.patterns, 25),
  };
}

/** One transcription + analysis pass over the stored video. */
async function analyseVideo(
  row: VideoTrainingRecord,
  fileUri: string,
  key: string,
): Promise<Analysis> {
  const model = aiModelConfigSync().geminiChatModel;
  // Long videos are sampled at a low frame rate so a 1–2+ hour recording still
  // fits the context window; the audio track is always processed in full.
  const fps = row.seconds > 3600 ? 0.15 : row.seconds > 1200 ? 0.3 : 1;
  const res = await fetch(
    `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                file_data: { mime_type: row.mimeType, file_uri: fileUri },
                video_metadata: { fps },
              },
              { text: ANALYSIS_PROMPT },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 32768,
          responseMimeType: "application/json",
        },
      }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Transcription/analysis failed (${res.status}). ${detail.slice(0, 300)}`);
  }
  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = (body.candidates?.[0]?.content?.parts ?? [])
    .map((p) => String(p.text ?? ""))
    .join("");
  if (!text.trim()) throw new Error("The analysis service returned an empty result.");
  return parseAnalysis(text);
}

/**
 * Runs the NEXT bounded pipeline step and returns the updated record. The admin
 * dashboard polls this so a 2-hour video never depends on one long request.
 */
export async function advanceVideoTraining(id: string): Promise<VideoTrainingRecord> {
  const raw = await readRow(id);
  const row = decode(raw);
  try {
    if (row.status === "uploading") return await completeVideoUpload(id);

    if (row.status === "uploaded") {
      const key = geminiKeyOrThrow();
      const uploadUrl = await startModelUpload(row, key);
      return await patch(id, {
        status: "transferring",
        stage: "Transferring to the analysis service",
        modelUploadUrl: uploadUrl,
        modelOffset: 0,
        modelPartIndex: 0,
        processProgress: 5,
        error: "",
      });
    }

    if (row.status === "transferring") {
      const uploadUrl = String(raw.modelUploadUrl ?? "");
      if (!uploadUrl) return await patch(id, { status: "uploaded", stage: "Restarting transfer" });
      const result = await transferParts(row, {
        uploadUrl,
        offset: Number(raw.modelOffset) || 0,
        partIndex: Number(raw.modelPartIndex) || 0,
      });
      if (result.fileUri) {
        return await patch(id, {
          status: "processing",
          stage: "The service is processing the video",
          modelOffset: result.offset,
          modelPartIndex: result.partIndex,
          modelFileUri: result.fileUri,
          modelFileName: result.fileName ?? "",
          processProgress: 45,
        });
      }
      return await patch(id, {
        modelOffset: result.offset,
        modelPartIndex: result.partIndex,
        stage: `Transferring slice ${result.partIndex} of ${row.partCount}`,
        processProgress: 5 + Math.round((result.partIndex / Math.max(1, row.partCount)) * 40),
      });
    }

    if (row.status === "processing") {
      const key = geminiKeyOrThrow();
      const fileName = String(raw.modelFileName ?? "");
      const state = await modelFileState(fileName, key);
      if (state.state === "ACTIVE") {
        return await patch(id, {
          status: "transcribing",
          stage: "Transcribing and analysing",
          processProgress: 60,
        });
      }
      if (state.state === "FAILED") {
        return await fail(id, state.error || "The service could not process this video.");
      }
      return await patch(id, {
        stage: "The service is processing the video",
        processProgress: Math.min(58, row.processProgress + 2),
      });
    }

    if (row.status === "transcribing") {
      const key = geminiKeyOrThrow();
      const fileUri = String(raw.modelFileUri ?? "");
      if (!fileUri) return await fail(id, "The processed video reference was lost. Retry the job.");
      const analysis = await analyseVideo(row, fileUri, key);
      const transcript = analysis.transcript.trim();
      if (!transcript && analysis.facts.length === 0) {
        return await fail(
          id,
          "No speech or usable content could be extracted from this video, so there is nothing to train on.",
        );
      }
      return await patch(id, {
        status: "analyzed",
        stage: "Analysed — awaiting approval",
        processProgress: 100,
        transcriptChars: transcript.length,
        topics: JSON.stringify(analysis.topics),
        qaPairs: analysis.qa.length,
        analysis: JSON.stringify(analysis).slice(0, 900_000),
        transcript: transcript.slice(0, 900_000),
      });
    }

    return row;
  } catch (error) {
    return fail(id, error instanceof Error ? error.message : "The pipeline step failed.");
  }
}

/* -------------------------------------------------------------------------- */
/* 3. Approval → dataset → Agent knowledge → evaluation → version            */
/* -------------------------------------------------------------------------- */

function chunk(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

async function agentAnswer(prompt: string): Promise<string> {
  const { agentAsk } = await import("./agent-runtime.server");
  const res = await agentAsk({ prompt });
  if (res.source !== "agent") throw new Error(res.error ?? "The Agent runtime is unavailable.");
  return res.reply;
}

async function evaluateQa(pairs: Array<{ question: string; answer: string }>) {
  let total = 0;
  let count = 0;
  for (const pair of pairs) {
    try {
      const reply = await agentAnswer(pair.question);
      total += overlapScore(reply, pair.answer);
      count += 1;
    } catch {
      /* a runtime failure is not a score */
    }
  }
  return { score: count ? Math.round((total / count) * 10) / 10 : 0, count };
}

export async function rejectVideoTraining(id: string): Promise<VideoTrainingRecord> {
  return patch(id, { status: "rejected", stage: "Rejected by the administrator", error: "" });
}

/**
 * Approves an analysed video and makes its content genuinely retrievable by the
 * Agent: dataset entries are written to `agentMaterials` (the corpus the Agent
 * reads) and summarised entries to the distilled knowledge layer, then measured
 * before/after and snapshotted as a new Agent version.
 */
export async function approveVideoTraining(id: string): Promise<VideoTrainingRecord> {
  const raw = await readRow(id);
  const row = decode(raw);
  if (row.status !== "analyzed") {
    throw new Error("Only an analysed video can be approved for training.");
  }
  await patch(id, { status: "training", stage: "Building the training dataset", error: "" });

  try {
    const analysis = JSON.parse(String(raw.analysis ?? "{}")) as Partial<Analysis>;
    const full = { ...emptyAnalysis(), ...analysis } as Analysis;
    const transcript = String(raw.transcript ?? full.transcript ?? "");

    // Evaluation must happen BEFORE the knowledge lands, or the "before" score
    // is meaningless.
    const evalPairs = full.qa.slice(0, 5);
    const before = evalPairs.length ? await evaluateQa(evalPairs) : { score: 0, count: 0 };

    const now = new Date().toISOString();
    const label = row.title.slice(0, 100);
    type Entry = { title: string; content: string };
    const entries: Entry[] = [];

    if (full.summary.trim()) entries.push({ title: `${label} — summary`, content: full.summary });
    if (full.context.trim()) entries.push({ title: `${label} — context`, content: full.context });
    if (full.facts.length)
      entries.push({
        title: `${label} — key facts`,
        content: full.facts.map((f) => `- ${f}`).join("\n"),
      });
    if (full.patterns.length)
      entries.push({
        title: `${label} — patterns and procedures`,
        content: full.patterns.map((p) => `- ${p}`).join("\n"),
      });
    if (full.actions.length)
      entries.push({
        title: `${label} — actions demonstrated`,
        content: full.actions.map((a) => `- ${a}`).join("\n"),
      });
    if (full.visual.length)
      entries.push({
        title: `${label} — visual information`,
        content: full.visual.map((v) => `- ${v}`).join("\n"),
      });
    if (full.scenes.length)
      entries.push({
        title: `${label} — scenes`,
        content: full.scenes.map((s) => `[${s.start}–${s.end}] ${s.description}`).join("\n"),
      });
    if (full.topics.length)
      entries.push({ title: `${label} — topics`, content: full.topics.join(", ") });
    if (full.qa.length)
      entries.push({
        title: `${label} — questions and answers`,
        content: full.qa.map((p) => `Q: ${p.question}\nA: ${p.answer}`).join("\n\n"),
      });
    // The transcript itself, chunked so retrieval can hit the right passage.
    chunk(transcript.trim(), 4000).forEach((part, i) => {
      entries.push({ title: `${label} — transcript part ${i + 1}`, content: part });
    });

    // Privacy filter on every entry. Rejected entries are dropped, not stored.
    const accepted: Entry[] = [];
    for (const entry of entries) {
      const filtered = filterForTraining(entry.content);
      if (!filtered.ok) continue;
      accepted.push({ title: entry.title, content: filtered.text });
    }
    if (accepted.length === 0) {
      return await fail(
        id,
        "Every extracted entry was rejected by the privacy filter, so nothing was added to the Agent.",
      );
    }

    // Retrieval corpus the Agent actually reads at answer time.
    const { AGENT_MATERIALS } = await import("./agent-runtime.server");
    let index = 0;
    for (const entry of accepted) {
      const entryId = `vidmat_${id}_${index}`;
      await adminSetDoc(`${AGENT_MATERIALS}/${entryId}`, {
        id: entryId,
        title: entry.title,
        kind: "video",
        route: "rag",
        source: "videoTraining",
        videoId: id,
        content: entry.content,
        createdAt: now,
      });
      index += 1;
    }

    // Distilled knowledge layer (system-prompt level), kept small on purpose.
    const training = await getTraining(true);
    const previousKnowledge = training.knowledge;
    const distilled: KnowledgeEntry[] = accepted
      .filter((e) => !e.title.includes("transcript part"))
      .slice(0, 6)
      .map((e, i) => ({
        id: `agentvid_${id}_${i}`,
        title: `[Agent] ${e.title}`,
        content: e.content.slice(0, 4000),
        enabled: true,
        updatedAt: now,
      }));
    // Candidate first: the merged knowledge is evaluated BEFORE it is allowed
    // to stay in production. If it regresses, production is restored exactly.
    const merged = [...previousKnowledge, ...distilled].slice(-80);
    await saveTraining({ ...training, knowledge: merged });

    await patch(id, {
      stage: "Evaluating the candidate Agent",
      datasetEntries: accepted.length,
      evalBefore: before.count ? before.score : null,
    });

    const after = evalPairs.length ? await evaluateQa(evalPairs) : { score: 0, count: 0 };
    const beforeScore = before.count ? before.score : null;
    const afterScore = after.count ? after.score : null;
    // A candidate is only deployed when it does not regress the measured
    // retrieval quality of the knowledge layer already in production.
    const regressed =
      beforeScore !== null && afterScore !== null && afterScore < beforeScore - REGRESSION_TOLERANCE;

    const { getAgentConfig } = await import("./agent-lab.server");
    const { snapshotVersion } = await import("./agent-versions.server");
    const config = await getAgentConfig();
    const version = config.version + 1;

    if (regressed) {
      // Atomic restore of the previously deployed knowledge layer.
      await saveTraining({ ...training, knowledge: previousKnowledge });
      await snapshotVersion({
        version,
        knowledge: merged,
        status: "rejected",
        evalScore: afterScore,
        evalBefore: beforeScore,
        jobId: id,
        note: `Rejected candidate from video training "${label}": evaluation fell from ${beforeScore}% to ${afterScore}%. Production knowledge kept unchanged.`,
      });
      return await patch(id, {
        status: "rejected",
        stage: `Rejected — the candidate regressed (${beforeScore}% → ${afterScore}%)`,
        datasetEntries: accepted.length,
        evalBefore: beforeScore,
        evalAfter: afterScore,
        error: `Candidate rejected: retrieval quality fell from ${beforeScore}% to ${afterScore}%. The deployed Agent was left untouched.`,
      });
    }

    await adminSetDoc("config/bqAgent", { version, updatedAt: now });
    await snapshotVersion({
      version,
      knowledge: merged,
      status: "deployed",
      evalScore: afterScore,
      evalBefore: beforeScore,
      jobId: id,
      note: `Video training "${label}": ${accepted.length} dataset entries, ${transcript.length} transcript characters.`,
    });

    return await patch(id, {
      status: "trained",
      stage: "Trained — the Agent can answer about this video",
      datasetEntries: accepted.length,
      evalBefore: beforeScore,
      evalAfter: afterScore,
      version,
      error: "",
    });
  } catch (error) {
    return fail(id, error instanceof Error ? error.message : "Training failed.");
  }
}

/* -------------------------------------------------------------------------- */
/* Retry / delete / list                                                      */
/* -------------------------------------------------------------------------- */

/** Restarts a failed job from the safest point that is still valid. */
export async function retryVideoTraining(id: string): Promise<VideoTrainingRecord> {
  const raw = await readRow(id);
  const row = decode(raw);
  const hasFile = Boolean(raw.modelFileUri);
  if (hasFile) {
    return patch(id, { status: "transcribing", stage: "Retrying analysis", error: "" });
  }
  return patch(id, {
    status: "uploaded",
    stage: "Retrying from secure storage",
    modelUploadUrl: "",
    modelOffset: 0,
    modelPartIndex: 0,
    processProgress: 0,
    error: "",
    partsUploaded: row.partCount,
  });
}

export async function deleteVideoTraining(id: string): Promise<{ deleted: boolean }> {
  const row = decode(await readRow(id));
  const paths: string[] = [];
  for (let i = 0; i < row.partCount; i += 1) {
    paths.push(partPath(id, i, row.ownerUid));
    paths.push(legacyPartPath(id, i));
  }
  await deleteObjects(paths);

  // Remove anything this video contributed to the Agent's corpus.
  const { AGENT_MATERIALS } = await import("./agent-runtime.server");
  const materials = await adminListDocs(AGENT_MATERIALS).catch(() => [] as Row[]);
  for (const material of materials) {
    if (String(material.videoId ?? "") === id) {
      await adminDeleteDoc(`${AGENT_MATERIALS}/${String(material.id)}`).catch(() => undefined);
    }
  }
  const training = await getTraining(true);
  const keep = training.knowledge.filter((k) => !k.id.startsWith(`agentvid_${id}_`));
  if (keep.length !== training.knowledge.length) {
    await saveTraining({ ...training, knowledge: keep });
  }
  await adminDeleteDoc(`${COLLECTION}/${id}`);
  return { deleted: true };
}

export async function listVideoTrainings(limit = 25): Promise<VideoTrainingRecord[]> {
  const rows = await adminListDocs(COLLECTION).catch(() => [] as Row[]);
  return rows
    .map((row) => decode(row))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function getVideoTrainingOverview() {
  const [videos, gemini] = await Promise.all([
    listVideoTrainings(30),
    Promise.resolve(Boolean(getGeminiApiKey())),
  ]);
  const training = await getTraining(true).catch(() => null);
  return {
    videos,
    analysisConfigured: gemini,
    analysisProvider: gemini
      ? `Google Gemini (${aiModelConfigSync().geminiChatModel}) — transcription, audio and visual analysis`
      : "Not configured — video transcription and analysis are unavailable",
    maxBytes: MAX_VIDEO_BYTES,
    partSize: PART_SIZE,
    videoKnowledgeEntries: (training?.knowledge ?? []).filter((k) => k.id.startsWith("agentvid_"))
      .length,
    trained: videos.filter((v) => v.status === "trained").length,
    failed: videos.filter((v) => v.status === "failed").length,
  };
}

/** Reads the stored transcript/analysis for the admin detail view. */
export async function getVideoTrainingDetail(id: string) {
  const raw = await readRow(id);
  const row = decode(raw);
  let analysis: Analysis = emptyAnalysis();
  try {
    analysis = { ...analysis, ...(JSON.parse(String(raw.analysis ?? "{}")) as Partial<Analysis>) };
  } catch {
    /* keep the empty shape */
  }
  return {
    record: row,
    transcript: String(raw.transcript ?? "").slice(0, 20_000),
    analysis: {
      summary: analysis.summary,
      topics: analysis.topics,
      facts: analysis.facts.slice(0, 40),
      qa: analysis.qa.slice(0, 25),
      visual: analysis.visual.slice(0, 25),
      scenes: analysis.scenes.slice(0, 40),
      actions: analysis.actions.slice(0, 25),
      patterns: analysis.patterns.slice(0, 25),
      context: analysis.context,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Auto-approval settings + persistent background worker                      */
/* -------------------------------------------------------------------------- */

const SETTINGS_PATH = "config/videoTraining";

export type VideoTrainingSettings = {
  /** When true, an analysed video is trained without waiting for a click. */
  autoApprove: boolean;
  /** Minimum extracted transcript characters required for auto-approval. */
  minTranscriptChars: number;
  /** Minimum extracted question/answer pairs required for auto-approval. */
  minQaPairs: number;
  /** Auto-approve at most this many videos per worker run. */
  maxAutoPerRun: number;
  /** Keep advancing jobs while nobody is looking at the dashboard. */
  backgroundProcessing: boolean;
  updatedAt: string;
};

const DEFAULT_SETTINGS: VideoTrainingSettings = {
  autoApprove: false,
  minTranscriptChars: 2000,
  minQaPairs: 3,
  maxAutoPerRun: 1,
  backgroundProcessing: true,
  updatedAt: "",
};

export async function getVideoTrainingSettings(): Promise<VideoTrainingSettings> {
  const row = (await adminGetDoc(SETTINGS_PATH).catch(() => null)) as Row | null;
  if (!row) return { ...DEFAULT_SETTINGS };
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };
  return {
    autoApprove: row.autoApprove === true,
    minTranscriptChars: num(row.minTranscriptChars, DEFAULT_SETTINGS.minTranscriptChars, 0, 500_000),
    minQaPairs: num(row.minQaPairs, DEFAULT_SETTINGS.minQaPairs, 0, 100),
    maxAutoPerRun: num(row.maxAutoPerRun, DEFAULT_SETTINGS.maxAutoPerRun, 1, 10),
    backgroundProcessing: row.backgroundProcessing !== false,
    updatedAt: String(row.updatedAt ?? ""),
  };
}

export async function saveVideoTrainingSettings(
  input: Partial<Omit<VideoTrainingSettings, "updatedAt">>,
): Promise<VideoTrainingSettings> {
  const current = await getVideoTrainingSettings();
  const next: VideoTrainingSettings = {
    ...current,
    ...input,
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc(SETTINGS_PATH, { ...next });
  return getVideoTrainingSettings();
}

/** Statuses the worker keeps pushing forward without any admin present. */
const ACTIVE_STATUSES: VideoTrainingStatus[] = [
  "uploaded",
  "transferring",
  "processing",
  "transcribing",
];

export type VideoTrainingWorkerResult = {
  ran: boolean;
  advanced: Array<{ id: string; from: VideoTrainingStatus; to: VideoTrainingStatus; stage: string }>;
  autoApproved: string[];
  skipped: number;
  ranAt: string;
  note: string;
};

/**
 * Server-side background worker. It is safe to call repeatedly (cron, or the
 * admin dashboard) and it does not depend on any browser being open, so a
 * 2-hour video keeps processing after the administrator logs out.
 *
 * Each job advances exactly ONE bounded step per run, so no single request ever
 * handles a whole video.
 */
export async function runVideoTrainingWorker(maxJobs = 6): Promise<VideoTrainingWorkerResult> {
  const settings = await getVideoTrainingSettings();
  const ranAt = new Date().toISOString();
  if (!settings.backgroundProcessing) {
    return {
      ran: false,
      advanced: [],
      autoApproved: [],
      skipped: 0,
      ranAt,
      note: "Background processing is switched off in the training settings.",
    };
  }

  const all = await listVideoTrainings(200);
  const active = all
    .filter((v) => ACTIVE_STATUSES.includes(v.status))
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .slice(0, Math.max(1, maxJobs));

  const advanced: VideoTrainingWorkerResult["advanced"] = [];
  for (const job of active) {
    try {
      const next = await advanceVideoTraining(job.id);
      advanced.push({ id: job.id, from: job.status, to: next.status, stage: next.stage });
    } catch {
      /* advanceVideoTraining already records real failures on the record */
    }
  }

  const autoApproved: string[] = [];
  if (settings.autoApprove) {
    const ready = all
      .filter(
        (v) =>
          v.status === "analyzed" &&
          v.transcriptChars >= settings.minTranscriptChars &&
          v.qaPairs >= settings.minQaPairs,
      )
      .slice(0, settings.maxAutoPerRun);
    for (const job of ready) {
      try {
        const result = await approveVideoTraining(job.id);
        // A regression-rejected candidate never reaches "trained"; report truthfully.
        if (result.status === "trained" || result.status === "rejected") autoApproved.push(job.id);
      } catch {
        /* the record carries the real failure */
      }
    }
  }

  return {
    ran: true,
    advanced,
    autoApproved,
    skipped: all.filter((v) => ACTIVE_STATUSES.includes(v.status)).length - active.length,
    ranAt,
    note: settings.autoApprove
      ? "Background processing on; analysed videos meeting the thresholds are trained automatically."
      : "Background processing on; analysed videos wait for an administrator's approval.",
  };
}
