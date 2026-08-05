/**
 * AI Studio server engine: generation, file storage and history.
 *
 * Generated files are stored in the platform's managed object storage and are
 * served back through the app's own signed `/api/file/...` route, so previews
 * and downloads always resolve. A record of every generation is written to
 * Firestore so a signed-in user always sees their history.
 */
import { generateText } from "ai";
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { getPricing, newId, spendCredits } from "@/lib/credits.server";
import { resolveChatModel } from "@/lib/ai-gateway.server";
import {
  buildDocx,
  buildPdf,
  markdownToBlocks,
  renderMusic,
  type MusicSpec,
  type PdfBlock,
} from "@/lib/file-writers.server";

const BUCKET = "generations";

export type StudioKind = "image" | "video" | "music" | "pdf" | "resume" | "document";

/** A file the user attached to a Studio request (reference photo, brief, CV…). */
export type StudioAttachment = {
  name: string;
  mimeType: string;
  /** `data:<mime>;base64,...` */
  dataUrl: string;
};

export type GenerationRecord = {
  id: string;
  kind: StudioKind;
  title: string;
  prompt: string;
  url: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  credits: number;
  option?: string;
  createdAt: string;
};

/* -------------------------------------------------------------------------- */
/* Storage                                                                    */
/* -------------------------------------------------------------------------- */

function storageConfig(): { base: string; key: string } {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("File storage is not configured on this server.");
  return { base: base.replace(/\/+$/, ""), key };
}

/** Signature that lets the `/api/file` route serve one stored object safely. */
export async function signStoragePath(path: string): Promise<string> {
  const { key } = storageConfig();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`bq-studio-file:${key}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(path));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 40);
}

export function storageObjectUrl(path: string): string {
  const { base } = storageConfig();
  return `${base}/storage/v1/object/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export function storageAuthHeaders(): Record<string, string> {
  const { key } = storageConfig();
  return { authorization: `Bearer ${key}`, apikey: key };
}

/** App-served, signed link for a stored object. */
export async function fileLink(path: string, fileName: string): Promise<string> {
  const token = await signStoragePath(path);
  return `/api/file/${path.split("/").map(encodeURIComponent).join("/")}?t=${token}&name=${encodeURIComponent(fileName)}`;
}

/** Upload bytes to managed storage and return the app link that serves them. */
export async function uploadGeneratedFile(input: {
  uid: string;
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
}): Promise<{ url: string; path: string }> {
  const safeName = input.fileName.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 90) || "file";
  const path = `${input.uid}/${Date.now()}-${newId().slice(0, 8)}-${safeName}`;
  const res = await fetch(storageObjectUrl(path), {
    method: "POST",
    headers: {
      ...storageAuthHeaders(),
      "content-type": input.contentType,
      "cache-control": "3600",
      "x-upsert": "true",
    },
    body: input.bytes as unknown as BodyInit,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Could not save the generated file (${res.status}). ${detail.slice(0, 160)}`.trim(),
    );
  }
  return { url: await fileLink(path, safeName), path };
}

/* -------------------------------------------------------------------------- */
/* Attachments                                                                */
/* -------------------------------------------------------------------------- */

const TEXTUAL = /^(text\/|application\/(json|xml|csv|x-yaml))/i;

function decodeDataUrl(dataUrl: string): Uint8Array {
  return base64ToBytes(dataUrl);
}

export function imageAttachments(attachments: StudioAttachment[] = []): StudioAttachment[] {
  return attachments.filter((a) => a.mimeType.startsWith("image/"));
}

/**
 * Turn attached files into plain text the writer model can use as source
 * material. Text-like files are decoded locally; images, PDFs and Office files
 * are read by the multimodal model.
 */
export async function readAttachments(
  attachments: StudioAttachment[] = [],
  hint = "Extract every useful detail from these files.",
): Promise<string> {
  if (attachments.length === 0) return "";
  const chunks: string[] = [];
  const forModel: StudioAttachment[] = [];

  for (const file of attachments.slice(0, 5)) {
    if (TEXTUAL.test(file.mimeType)) {
      const text = new TextDecoder().decode(decodeDataUrl(file.dataUrl)).slice(0, 12_000);
      chunks.push(`--- ${file.name} ---\n${text}`);
    } else {
      forModel.push(file);
    }
  }

  if (forModel.length > 0) {
    const resolved = resolveChatModel();
    if (resolved) {
      try {
        const { text } = await generateText({
          model: resolved.model,
          system:
            "You read attached files for a document generator. Transcribe and summarise the useful content faithfully. " +
            "Never invent details that are not in the files.",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: hint },
                ...forModel.map((file) =>
                  file.mimeType.startsWith("image/")
                    ? ({ type: "image", image: file.dataUrl } as const)
                    : ({
                        type: "file",
                        data: file.dataUrl,
                        mediaType: file.mimeType,
                        filename: file.name,
                      } as const),
                ),
              ],
            },
          ],
        });
        if (text.trim()) chunks.push(`--- attached files ---\n${text.trim()}`);
      } catch (error) {
        console.error("attachment read failed", error);
      }
    }
  }

  return chunks.join("\n\n").slice(0, 16_000);
}

/* -------------------------------------------------------------------------- */
/* History                                                                    */
/* -------------------------------------------------------------------------- */

export async function recordGeneration(
  uid: string,
  record: Omit<GenerationRecord, "id" | "createdAt">,
): Promise<GenerationRecord> {
  const full: GenerationRecord = {
    ...record,
    id: newId(),
    createdAt: new Date().toISOString(),
  };
  try {
    await adminSetDoc(`aiGenerations/${full.id}`, {
      ...full,
      uid,
      createdAtMs: Date.now(),
    });
  } catch (error) {
    console.error("generation history write failed", error);
  }
  return full;
}

export async function listGenerationHistory(uid: string, limit = 60): Promise<GenerationRecord[]> {
  const { adminQuery } = await import("@/lib/firebase-admin.server");
  try {
    const rows = await adminQuery({
      from: [{ collectionId: "aiGenerations" }],
      where: {
        fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
      },
      limit,
    });
    return (rows as unknown as GenerationRecord[])
      .map((row) => ({ ...row, createdAt: String(row.createdAt ?? "") }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    console.error("generation history read failed", error);
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* Credits                                                                    */
/* -------------------------------------------------------------------------- */

/** Look up the admin-editable price of a studio feature. */
export async function featureCredits(featureId: string, fallback: number): Promise<number> {
  try {
    const pricing = await getPricing();
    const feature = pricing.features?.find((f) => f.id === featureId);
    if (feature && feature.enabled === false) {
      throw new Error("This feature is currently disabled by the administrator.");
    }
    return feature ? feature.credits : fallback;
  } catch (error) {
    if (error instanceof Error && error.message.includes("disabled")) throw error;
    return fallback;
  }
}

export async function chargeFeature(input: {
  uid: string;
  featureId: string;
  fallback: number;
  note: string;
}): Promise<number> {
  const credits = await featureCredits(input.featureId, input.fallback);
  await spendCredits({
    uid: input.uid,
    feature: input.featureId,
    credits,
    note: input.note,
  });
  return credits;
}

/* -------------------------------------------------------------------------- */
/* Text generation helper                                                     */
/* -------------------------------------------------------------------------- */

export async function writeCopy(system: string, prompt: string): Promise<string> {
  const resolved = resolveChatModel();
  if (!resolved) throw new Error("AI text generation is not configured.");
  const { text } = await generateText({ model: resolved.model, system, prompt });
  return text.trim();
}

/* -------------------------------------------------------------------------- */
/* Image generation                                                           */
/* -------------------------------------------------------------------------- */

export type ImageQuality = "standard" | "hd" | "4k";

export const IMAGE_QUALITY: Record<
  ImageQuality,
  { label: string; featureId: string; fallback: number; hint: string }
> = {
  standard: {
    label: "Standard",
    featureId: "image-basic",
    fallback: 20,
    hint: "clean, well-composed image, 1024x1024",
  },
  hd: {
    label: "HD",
    featureId: "image-hd",
    fallback: 40,
    hint: "high definition, sharp detail, professional lighting, 2048x2048 quality",
  },
  "4k": {
    label: "4K / Ultra",
    featureId: "image-4k",
    fallback: 80,
    hint: "ultra high resolution 4K masterpiece, hyper detailed textures, cinematic lighting, photographic clarity",
  },
};

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Generate one image through the Lovable AI Gateway. Returns PNG bytes. */
export async function generateImageBytes(
  prompt: string,
  quality: ImageQuality,
  attachments: StudioAttachment[] = [],
): Promise<Uint8Array> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("AI image generation is not configured.");
  const refs = imageAttachments(attachments).slice(0, 3);
  const instruction = `${prompt}\n\nRender this as a ${IMAGE_QUALITY[quality].hint}.${
    refs.length > 0
      ? "\n\nUse the attached image(s) as the base: apply the requested edit and keep the subject recognisable."
      : ""
  }`;
  const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-3-pro-image",
      messages: [
        {
          role: "user",
          content:
            refs.length > 0
              ? [
                  { type: "text", text: instruction },
                  ...refs.map((file) => ({
                    type: "image_url",
                    image_url: { url: file.dataUrl },
                  })),
                ]
              : instruction,
        },
      ],
      modalities: ["image", "text"],
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("Image service is busy. Please try again shortly.");
    if (res.status === 402) throw new Error("The AI image service is out of provider credits.");
    throw new Error(`Image generation failed (${res.status}). ${detail.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    data?: Array<{ b64_json?: string }>;
    error?: { message?: string };
  };
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error(
      json.error?.message ??
        "The image could not be generated. Try rephrasing the prompt (no real people or trademarked characters).",
    );
  }
  return base64ToBytes(b64);
}

/* -------------------------------------------------------------------------- */
/* Video generation (Google Veo, long running)                                */
/* -------------------------------------------------------------------------- */

export type VideoQuality = "hd" | "4k";

const VEO_MODEL = "veo-3.0-fast-generate-001";

function geminiKey(): string {
  const key = process.env.GEMINI_API_KEY ?? process.env.Geminiapikey;
  if (!key) throw new Error("AI video generation is not configured on this account.");
  return key.trim();
}

/** Kick off a Veo generation. Returns the long-running operation name. */
export async function startVideoOperation(
  prompt: string,
  quality: VideoQuality,
  attachments: StudioAttachment[] = [],
): Promise<string> {
  const reference = imageAttachments(attachments)[0];
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${VEO_MODEL}:predictLongRunning`,
    {
      method: "POST",
      headers: { "x-goog-api-key": geminiKey(), "content-type": "application/json" },
      body: JSON.stringify({
        instances: [
          reference
            ? {
                prompt,
                image: {
                  bytesBase64Encoded: reference.dataUrl.slice(
                    reference.dataUrl.indexOf(",") + 1,
                  ),
                  mimeType: reference.mimeType,
                },
              }
            : { prompt },
        ],
        parameters: {
          aspectRatio: "16:9",
          resolution: quality === "4k" ? "1080p" : "720p",
        },
      }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Video generation could not start (${res.status}). ${detail.slice(0, 200)}`);
  }
  const json = (await res.json()) as { name?: string };
  if (!json.name) throw new Error("Video generation did not return a job reference.");
  return json.name;
}

export type VideoOperationResult =
  | { status: "pending" }
  | { status: "ready"; bytes: Uint8Array }
  | { status: "failed"; message: string };

export async function pollVideoOperation(name: string): Promise<VideoOperationResult> {
  const key = geminiKey();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/${name}`, {
    headers: { "x-goog-api-key": key },
  });
  if (!res.ok) return { status: "failed", message: `Could not check the video job (${res.status}).` };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (!json.done) return { status: "pending" };
  if (json.error) {
    return { status: "failed", message: String(json.error.message ?? "Video generation failed.") };
  }
  const sample = json.response?.generateVideoResponse?.generatedSamples?.[0] ??
    json.response?.generatedSamples?.[0] ??
    json.response?.videos?.[0];
  const uri: string | undefined = sample?.video?.uri ?? sample?.uri ?? sample?.video?.url;
  const inlineB64: string | undefined =
    sample?.video?.bytesBase64Encoded ?? sample?.bytesBase64Encoded;
  if (inlineB64) return { status: "ready", bytes: base64ToBytes(inlineB64) };
  if (!uri) return { status: "failed", message: "The video job finished without a file." };
  const file = await fetch(uri, { headers: { "x-goog-api-key": key } });
  if (!file.ok) return { status: "failed", message: `Could not download the video (${file.status}).` };
  return { status: "ready", bytes: new Uint8Array(await file.arrayBuffer()) };
}

export async function saveVideoJob(
  uid: string,
  job: { id: string; operation: string; prompt: string; quality: string; credits: number },
): Promise<void> {
  await adminSetDoc(`users/${uid}/videoJobs/${job.id}`, { ...job, createdAt: new Date().toISOString() });
}

export async function readVideoJob(
  uid: string,
  id: string,
): Promise<{ operation: string; prompt: string; quality: string; credits: number } | null> {
  const doc = await adminGetDoc(`users/${uid}/videoJobs/${id}`);
  if (!doc?.operation) return null;
  return {
    operation: String(doc.operation),
    prompt: String(doc.prompt ?? ""),
    quality: String(doc.quality ?? "hd"),
    credits: Number(doc.credits ?? 0),
  };
}

/* -------------------------------------------------------------------------- */
/* Music                                                                      */
/* -------------------------------------------------------------------------- */

export async function composeMusic(
  prompt: string,
  seconds = 45,
): Promise<{ spec: MusicSpec; bytes: Uint8Array }> {
  const raw = await writeCopy(
    "You are a composer. Reply with ONLY minified JSON, no prose and no code fences. Shape: " +
      '{"title":string,"tempo":number,"mood":string,"chords":string[],"melody":[{"note":"A4","beats":1}]}. ' +
      "Use 4 to 8 chords (e.g. Am, F, Cmaj7) and 16 to 40 melody notes in scientific pitch notation between C3 and C6. " +
      "The melody must fit the chords musically.",
    `Compose a short instrumental track for this request: ${prompt}`,
  );
  const json = raw.replace(/```(json)?/g, "").trim();
  let spec: MusicSpec;
  try {
    spec = JSON.parse(json.slice(json.indexOf("{"), json.lastIndexOf("}") + 1)) as MusicSpec;
  } catch {
    spec = { title: "Untitled track", tempo: 96, mood: prompt, chords: [], melody: [] };
  }
  spec.chords = Array.isArray(spec.chords) ? spec.chords.slice(0, 16).map(String) : [];
  spec.melody = Array.isArray(spec.melody)
    ? spec.melody
        .slice(0, 120)
        .map((n) => ({ note: String(n?.note ?? "A4"), beats: Number(n?.beats ?? 1) || 1 }))
    : [];
  if (!spec.title) spec.title = "AI track";
  return { spec, bytes: renderMusic(spec, Math.min(180, Math.max(5, Math.round(seconds)))) };
}

/* -------------------------------------------------------------------------- */
/* Documents                                                                  */
/* -------------------------------------------------------------------------- */

export type DocFormat = "pdf" | "docx" | "txt" | "md" | "html" | "csv";

export const DOC_FORMATS: Record<DocFormat, { label: string; contentType: string; ext: string }> = {
  pdf: { label: "PDF", contentType: "application/pdf", ext: "pdf" },
  docx: {
    label: "Word (DOCX)",
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: "docx",
  },
  txt: { label: "Plain text", contentType: "text/plain; charset=utf-8", ext: "txt" },
  md: { label: "Markdown", contentType: "text/markdown; charset=utf-8", ext: "md" },
  html: { label: "Web page (HTML)", contentType: "text/html; charset=utf-8", ext: "html" },
  csv: { label: "Spreadsheet (CSV)", contentType: "text/csv; charset=utf-8", ext: "csv" },
};

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "bq-sqwad"
  );
}

export function renderDocument(input: {
  format: DocFormat;
  title: string;
  markdown: string;
}): Uint8Array {
  const encoder = new TextEncoder();
  switch (input.format) {
    case "pdf":
      return buildPdf(markdownToBlocks(input.markdown, input.title));
    case "docx":
      return buildDocx(input.markdown, input.title);
    case "md":
      return encoder.encode(`# ${input.title}\n\n${input.markdown}\n`);
    case "txt":
      return encoder.encode(
        `${input.title}\n\n${input.markdown.replace(/^#{1,6}\s*/gm, "").replace(/\*\*/g, "")}\n`,
      );
    case "csv": {
      const lines = input.markdown
        .split(/\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const rows = lines.map((line) => {
        const cells = line.includes("|")
          ? line.split("|").map((c) => c.trim()).filter(Boolean)
          : [line.replace(/^([-*•]|\d+\.)\s*/, "")];
        return cells.map((c) => `"${c.replace(/"/g, '""')}"`).join(",");
      });
      return encoder.encode(`"${input.title.replace(/"/g, '""')}"\n${rows.join("\n")}\n`);
    }
    case "html":
    default: {
      const body = input.markdown
        .split(/\n\n+/)
        .map((chunk) => {
          const trimmed = chunk.trim();
          if (/^#{1,6}\s/.test(trimmed)) {
            const level = Math.min(6, (trimmed.match(/^#+/)?.[0].length ?? 1) + 1);
            return `<h${level}>${trimmed.replace(/^#{1,6}\s*/, "")}</h${level}>`;
          }
          if (/^([-*•]|\d+\.)\s/m.test(trimmed)) {
            const items = trimmed
              .split(/\n/)
              .map((l) => `<li>${l.replace(/^\s*([-*•]|\d+\.)\s*/, "")}</li>`)
              .join("");
            return `<ul>${items}</ul>`;
          }
          return `<p>${trimmed.replace(/\n/g, "<br/>")}</p>`;
        })
        .join("\n");
      return encoder.encode(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${input.title}</title>` +
          `<style>body{font-family:system-ui,sans-serif;max-width:44rem;margin:3rem auto;padding:0 1.25rem;line-height:1.6;color:#111}h1{font-size:1.9rem}</style>` +
          `</head><body><h1>${input.title}</h1>${body}</body></html>`,
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Resume                                                                     */
/* -------------------------------------------------------------------------- */

export type ResumeInput = {
  fullName: string;
  headline?: string;
  email?: string;
  phone?: string;
  location?: string;
  links?: string;
  summary?: string;
  experience?: string;
  education?: string;
  skills?: string;
  polish: boolean;
};

export async function buildResume(
  input: ResumeInput,
): Promise<{ bytes: Uint8Array; markdown: string }> {
  let summary = input.summary ?? "";
  let experience = input.experience ?? "";
  if (input.polish) {
    const polished = await writeCopy(
      "You are an expert CV writer. Rewrite the material into strong, concise, achievement-led resume content. " +
        "Reply with exactly two sections in this format and nothing else:\nSUMMARY:\n<3 sentence professional summary>\nEXPERIENCE:\n<bullet points starting with '- ', keeping the roles, employers and dates given>",
      `Name: ${input.fullName}\nTarget role: ${input.headline ?? "n/a"}\nSummary notes: ${summary || "n/a"}\nExperience notes:\n${experience || "n/a"}\nSkills: ${input.skills ?? "n/a"}`,
    );
    const summaryPart = /SUMMARY:\s*([\s\S]*?)(?:EXPERIENCE:|$)/i.exec(polished)?.[1]?.trim();
    const experiencePart = /EXPERIENCE:\s*([\s\S]*)$/i.exec(polished)?.[1]?.trim();
    if (summaryPart) summary = summaryPart;
    if (experiencePart) experience = experiencePart;
  }

  const contact = [input.email, input.phone, input.location, input.links]
    .filter((v) => v && v.trim())
    .join("  |  ");

  const blocks: PdfBlock[] = [{ kind: "title", text: input.fullName }];
  if (input.headline) blocks.push({ kind: "text", text: input.headline });
  if (contact) blocks.push({ kind: "text", text: contact });
  blocks.push({ kind: "rule" });

  const section = (heading: string, body?: string) => {
    if (!body || !body.trim()) return;
    blocks.push({ kind: "heading", text: heading.toUpperCase() });
    for (const line of body.split(/\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^([-*•]|\d+\.)\s*/.test(trimmed)) {
        blocks.push({ kind: "bullet", text: trimmed.replace(/^([-*•]|\d+\.)\s*/, "") });
      } else {
        blocks.push({ kind: "text", text: trimmed });
      }
    }
  };

  section("Professional summary", summary);
  section("Experience", experience);
  section("Education", input.education);
  section("Skills", input.skills);

  const markdown = [
    input.headline ? `## ${input.headline}` : "",
    contact,
    summary ? `### Professional summary\n${summary}` : "",
    experience ? `### Experience\n${experience}` : "",
    input.education ? `### Education\n${input.education}` : "",
    input.skills ? `### Skills\n${input.skills}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { bytes: buildPdf(blocks), markdown };
}
/* -------------------------------------------------------------------------- */
/* Professional image editing                                                */
/* -------------------------------------------------------------------------- */

import type { QualityLevel } from "@/lib/quality-pricing";
import { QUALITY_LABEL as QUALITY_LABEL_MAP } from "@/lib/quality-pricing";

export type EditImageOperation =
  | "remove-background"
  | "replace-background-text"
  | "replace-background-image"
  | "enhance"
  | "remove-object"
  | "replace-object";

const EDIT_QUALITY_HINT: Record<QualityLevel, string> = {
  standard: "a clean, well-composed result",
  hd: "a high definition result, sharp detail, professional lighting",
  "2k": "a 2K-sharp result with refined detail and accurate colour",
  "4k": "an ultra high resolution 4K result, hyper detailed, photographic clarity",
};

export function imageEditInstruction(
  op: EditImageOperation,
  detail: string,
  quality: QualityLevel,
): string {
  const q = EDIT_QUALITY_HINT[quality];
  switch (op) {
    case "remove-background":
      return `Remove the background from this photo completely, leaving only the main subject cleanly cut out on a plain white background. Do not alter the subject itself. Produce ${q}.`;
    case "replace-background-text":
      return `Replace the background of this photo with: ${detail}. Keep the main subject exactly as it is, but match its lighting, shadows and perspective to the new background. Produce ${q}.`;
    case "replace-background-image":
      return `Replace the background of the first photo with the scene shown in the second photo. Keep the main subject from the first photo unchanged, and match lighting, shadows and perspective to the new background. Produce ${q}.`;
    case "enhance":
      return `Enhance this photo: increase sharpness and clarity, correct exposure and colour balance, remove noise and compression artefacts, and add fine detail. Do not change the composition or the subject. Produce ${q}.`;
    case "remove-object":
      return `Remove the following from this photo and realistically reconstruct what should be behind it: ${detail}. Keep everything else in the photo unchanged. Produce ${q}.`;
    case "replace-object":
      return `In this photo, replace ${detail}. Keep the rest of the photo unchanged and match the lighting and perspective of the replacement. Produce ${q}.`;
    default:
      return detail;
  }
}

/** Edit an existing image through the gateway's chat-shape image model. */
export async function editImageBytes(input: {
  image: StudioAttachment;
  operation: EditImageOperation;
  detail: string;
  quality: QualityLevel;
  backgroundImage?: StudioAttachment;
}): Promise<Uint8Array> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("AI image editing is not configured.");
  const instruction = imageEditInstruction(input.operation, input.detail, input.quality);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const content: any[] = [
    { type: "text", text: instruction },
    { type: "image_url", image_url: { url: input.image.dataUrl } },
  ];
  if (input.operation === "replace-background-image" && input.backgroundImage) {
    content.push({ type: "image_url", image_url: { url: input.backgroundImage.dataUrl } });
  }
  const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-3-pro-image",
      messages: [{ role: "user", content }],
      modalities: ["image", "text"],
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("The image editing service is busy. Please try again shortly.");
    if (res.status === 402) throw new Error("The AI image service is out of provider credits.");
    throw new Error(`Image editing failed (${res.status}). ${detail.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    data?: Array<{ b64_json?: string }>;
    error?: { message?: string };
  };
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error(
      json.error?.message ?? "The image edit could not be completed. Try a clearer instruction.",
    );
  }
  return base64ToBytes(b64);
}

/* -------------------------------------------------------------------------- */
/* Professional video editing (image-to-video regeneration via Veo)          */
/* -------------------------------------------------------------------------- */

export type EditVideoOperation =
  | "replace-background-text"
  | "replace-background-video"
  | "generate-background"
  | "remove-object"
  | "enhance-scene"
  | "auto-edit";

export function videoEditInstruction(op: EditVideoOperation, detail: string): string {
  switch (op) {
    case "replace-background-text":
      return `Recreate this scene as a smooth cinematic video, replacing the background with: ${detail}. Keep the main subject's appearance, pose and motion consistent with the reference frame.`;
    case "replace-background-video":
      return `Recreate this scene as a smooth cinematic video, placing the main subject from the reference frame in front of the background style shown, matched in lighting and perspective.`;
    case "generate-background":
      return `Generate a short cinematic video that continues naturally from the reference frame, rendering the background as: ${detail}.`;
    case "remove-object":
      return `Recreate this scene as a smooth cinematic video with the following removed and realistically filled in: ${detail}. Keep the rest of the scene and subject consistent with the reference frame.`;
    case "enhance-scene":
      return `Recreate this scene as a smooth, sharp, professionally graded cinematic video: improved lighting, colour and clarity, same subject and composition as the reference frame.`;
    case "auto-edit":
      return `Recreate this scene as a polished, professionally edited cinematic video with smooth camera motion, balanced colour grading and cinematic pacing, keeping the subject and composition from the reference frame. ${detail}`;
    default:
      return detail;
  }
}

/** Generalised Veo kickoff used by both video generation and video editing. */
export async function startVeoOperation(
  prompt: string,
  resolution: "720p" | "1080p",
  reference?: StudioAttachment,
): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${VEO_MODEL}:predictLongRunning`,
    {
      method: "POST",
      headers: { "x-goog-api-key": geminiKey(), "content-type": "application/json" },
      body: JSON.stringify({
        instances: [
          reference
            ? {
                prompt,
                image: {
                  bytesBase64Encoded: reference.dataUrl.slice(reference.dataUrl.indexOf(",") + 1),
                  mimeType: reference.mimeType,
                },
              }
            : { prompt },
        ],
        parameters: { aspectRatio: "16:9", resolution },
      }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`The video job could not start (${res.status}). ${detail.slice(0, 200)}`);
  }
  const json = (await res.json()) as { name?: string };
  if (!json.name) throw new Error("The video job did not return a job reference.");
  return json.name;
}

export function veoResolution(quality: QualityLevel): "720p" | "1080p" {
  return quality === "4k" || quality === "2k" ? "1080p" : "720p";
}

/* -------------------------------------------------------------------------- */
/* Generalised video job record (used for both generation and editing)       */
/* -------------------------------------------------------------------------- */

export type VideoJob = {
  id: string;
  operation: string;
  title: string;
  quality: string;
  credits: number;
  seconds: number;
  kind: "generate" | "edit";
};

export async function saveVideoJob(uid: string, job: VideoJob): Promise<void> {
  await adminSetDoc(`users/${uid}/videoJobs/${job.id}`, { ...job, createdAt: new Date().toISOString() });
}

export async function readVideoJob(uid: string, id: string): Promise<VideoJob | null> {
  const doc = await adminGetDoc(`users/${uid}/videoJobs/${id}`);
  if (!doc?.operation) return null;
  return {
    id,
    operation: String(doc.operation),
    title: String(doc.title ?? ""),
    quality: String(doc.quality ?? "hd"),
    credits: Number(doc.credits ?? 0),
    seconds: Number(doc.seconds ?? 5),
    kind: doc.kind === "edit" ? "edit" : "generate",
  };
}

export function qualityLabel(quality: string): string {
  return (QUALITY_LABEL_MAP as Record<string, string>)[quality] ?? quality;
}

/* -------------------------------------------------------------------------- */
/* AI Music Studio                                                            */
/* -------------------------------------------------------------------------- */

export type MusicMode = "song" | "background" | "instrumental" | "sfx";

const MUSIC_STYLE_BRIEF: Record<MusicMode, string> = {
  song: "This is a full song arrangement: energetic, structured, with a clear memorable hook.",
  background: "This is unobtrusive background/ambient music: mellow, loopable, non-distracting.",
  instrumental: "This is a full instrumental track with a clear melodic hook and no implied vocals.",
  sfx: "This is a short sound effect, not a musical arrangement: keep it simple and textural.",
};

export async function generateMusicBytes(input: {
  prompt: string;
  seconds: number;
  mode: MusicMode;
}): Promise<{ spec: MusicSpec; bytes: Uint8Array }> {
  const brief = MUSIC_STYLE_BRIEF[input.mode];
  return composeMusic(`${input.prompt}\n\n${brief}`, input.seconds);
}
