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
  planSegments,
  pollVeoClip,
  startVeoClip,
  veoPreflight,
  type VeoSegmentSpec,
} from "@/lib/veo.server";
import {
  buildDocx,
  buildPdf,
  markdownToBlocks,
  type MusicSpec,
  type PdfBlock,
} from "@/lib/file-writers.server";
import {
  EMPTY_PLAN,
  readPromptHints,
  renderTrack,
  type MusicPlan,
  type SectionName,
} from "@/lib/music-engine.server";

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
    {
      try {
        const { runAssistant } = await import("@/lib/assistant.server");
        const { text } = await runAssistant({
          feature: "studio-file-analysis",
          hasFile: true,
          routingText: hint,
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
  const { runAssistant } = await import("@/lib/assistant.server");
  const { text } = await runAssistant({ feature: "studio-copy", system, prompt });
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
  const { operation } = await startVeoClip({
    prompt,
    resolution: quality === "4k" ? "1080p" : "720p",
    seconds: 8,
    reference,
  });
  return operation;
}

export type VideoOperationResult =
  | { status: "pending" }
  | { status: "ready"; bytes: Uint8Array }
  | { status: "failed"; message: string };

export async function pollVideoOperation(name: string): Promise<VideoOperationResult> {
  if (name.startsWith("heygen:")) {
    const { getHeygenStatus, downloadHeygenVideo } = await import("@/lib/heygen.server");
    const status = await getHeygenStatus(name.slice(7));
    if (status.status === "pending") return { status: "pending" };
    if (status.status === "failed") return { status: "failed", message: status.message };
    return { status: "ready", bytes: await downloadHeygenVideo(status.url) };
  }
  if (name.startsWith("kyma:")) {
    const { pollKymaJob } = await import("@/lib/kyma.server");
    const result = await pollKymaJob(name);
    return result.status === "pending" ? { status: "pending" } : result;
  }
  if (name.startsWith("kling:")) {
    const { pollKlingClip } = await import("@/lib/kling.server");
    const result = await pollKlingClip(name);
    return result.status === "pending" ? { status: "pending" } : result;
  }
  return pollVeoClip(name);
}

/* -------------------------------------------------------------------------- */
/* Music                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Strip anything that looks like an instruction to the model out of a user
 * prompt, so a "composition brief" cannot hijack the composer (prompt
 * injection). Musical intent survives; imperative meta-instructions do not.
 */
function sanitizeMusicPrompt(prompt: string): string {
  return String(prompt)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/```+/g, " ")
    .replace(/\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above|earlier)\s+\w+/gi, " ")
    .replace(/\b(system|developer|assistant)\s*(prompt|message|instruction)s?\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

const SECTION_KEYS: SectionName[] = [
  "intro",
  "verse",
  "prechorus",
  "chorus",
  "bridge",
  "solo",
  "outro",
];

/** Ask the model for a full composition plan, then validate it hard. */
async function planComposition(prompt: string, seconds: number): Promise<MusicPlan> {
  const raw = await writeCopy(
    "You are a professional composer, arranger and lyricist. Reply with ONLY minified JSON, " +
      "no prose and no code fences. Shape: " +
      '{"title":string,"tempo":number,"key":string,"mood":string,"genre":string,' +
      '"instruments":string[],"language":string,"vocals":boolean,"lyrics":string[],' +
      '"progressions":{"intro":string[],"verse":string[],"prechorus":string[],"chorus":string[],' +
      '"bridge":string[],"solo":string[],"outro":string[]},' +
      '"melody":[{"note":"A4","beats":1}]}. ' +
      "Give 2-8 chord names per section (e.g. Am, F, Cmaj7, Dsus4); the chorus must differ from " +
      "the verse. Give 16-48 melody notes in scientific pitch notation between C3 and C6 that fit " +
      "the harmony. Set vocals true only when the request implies singing, and then write 2-6 " +
      "short lyric lines in the requested language. Honour any requested tempo, genre, mood, " +
      "instruments and language exactly.",
    `Compose an original ${Math.round(seconds)}-second piece for this request: ${prompt}`,
  );
  const json = raw.replace(/```(json)?/g, "").trim();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(json.slice(json.indexOf("{"), json.lastIndexOf("}") + 1)) as Record<
      string,
      unknown
    >;
  } catch {
    parsed = {};
  }

  const str = (value: unknown, fallback: string, max = 90) =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;
  const progressionsRaw = (parsed.progressions ?? {}) as Record<string, unknown>;
  const progressions: MusicPlan["progressions"] = {};
  for (const key of SECTION_KEYS) {
    const list = progressionsRaw[key];
    if (Array.isArray(list) && list.length) {
      progressions[key] = list.slice(0, 8).map((c) => String(c).slice(0, 12));
    }
  }
  const melody = Array.isArray(parsed.melody)
    ? (parsed.melody as Array<Record<string, unknown>>).slice(0, 160).map((n) => ({
        note: String(n?.note ?? "A4").slice(0, 5),
        beats: Math.min(4, Math.max(0.25, Number(n?.beats ?? 1) || 1)),
      }))
    : [];

  return {
    ...EMPTY_PLAN,
    title: str(parsed.title, "AI track"),
    tempo: Math.min(200, Math.max(50, Math.round(Number(parsed.tempo) || 96))),
    key: str(parsed.key, EMPTY_PLAN.key, 24),
    mood: str(parsed.mood, prompt, 120),
    genre: str(parsed.genre, EMPTY_PLAN.genre, 60),
    language: str(parsed.language, "", 40) || undefined,
    instruments: Array.isArray(parsed.instruments)
      ? parsed.instruments.slice(0, 8).map((i) => String(i).slice(0, 30))
      : [],
    vocals: parsed.vocals === true,
    lyrics: Array.isArray(parsed.lyrics)
      ? parsed.lyrics.slice(0, 8).map((l) => String(l).slice(0, 160))
      : [],
    progressions,
    melody,
  };
}

/**
 * Compose and render a track whose length matches `seconds` exactly.
 * The returned `spec` keeps the legacy shape so existing callers keep working.
 */
export async function composeMusic(
  prompt: string,
  seconds = 45,
  mode: MusicMode = "instrumental",
): Promise<{
  spec: MusicSpec;
  bytes: Uint8Array;
  plan: MusicPlan;
  detail: { seconds: number; sections: string; vocals: boolean };
}> {
  const clean = sanitizeMusicPrompt(prompt);
  const target = Math.min(300, Math.max(3, Math.round(seconds)));
  const hints = readPromptHints(clean);
  const plan = await planComposition(clean, target);
  const track = renderTrack(plan, target, mode, hints);
  const spec: MusicSpec = {
    title: plan.title,
    tempo: track.tempo,
    mood: plan.mood,
    chords: plan.progressions.chorus ?? plan.progressions.verse ?? [],
    melody: plan.melody,
  };
  return {
    spec,
    bytes: track.bytes,
    plan,
    detail: {
      seconds: track.seconds,
      sections: track.sections.map((s) => s.name).join(" → "),
      vocals: track.vocals,
    },
  };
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
          ? line
              .split("|")
              .map((c) => c.trim())
              .filter(Boolean)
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
    if (res.status === 429)
      throw new Error("The image editing service is busy. Please try again shortly.");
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
  seconds = 8,
): Promise<string> {
  const { operation } = await startVeoClip({ prompt, resolution, seconds, reference });
  return operation;
}

export type VideoSegment = {
  operation: string;
  model: string;
  seconds: number;
  provider?: "veo" | "kling" | "kyma" | "heygen";
};

/**
 * Presenter-first rendering: every prompt — with or without a script, with or
 * without a photo — is produced by a presenter avatar. A photo is turned into a
 * speaking presenter; otherwise a studio presenter delivers the script the
 * assistant writes from the prompt.
 */
export async function startPresenterSegments(input: {
  prompt: string;
  seconds: number;
  resolution: "720p" | "1080p" | "4k";
  aspect?: "16:9" | "9:16" | "1:1";
  reference?: StudioAttachment | undefined;
  requestId?: string | null;
}): Promise<VideoSegment[]> {
  const { startPresenterVideo } = await import("@/lib/heygen.server");
  const photo =
    input.reference && input.reference.mimeType.startsWith("image/")
      ? {
          bytes: decodeDataUrl(input.reference.dataUrl),
          contentType: input.reference.mimeType,
        }
      : undefined;
  const ref = await startPresenterVideo({
    prompt: input.prompt,
    seconds: input.seconds,
    resolution: input.resolution,
    aspect: input.aspect ?? "16:9",
    ...(photo ? { photo } : {}),
    ...(input.requestId ? { idempotencyKey: input.requestId } : {}),
  });
  return [
    {
      operation: `heygen:${ref}`,
      model: "bq-presenter",
      seconds: input.seconds,
      provider: "heygen",
    },
  ];
}

/**
 * Start a video job for an approved BQ video model (the registry in
 * `video-models.ts` decides the engine). Kyma-backed models — including the
 * default "Kling 2.5 Pro" — go straight to Kyma; anything else falls back to
 * the existing Veo/Kling path, unchanged.
 */
export async function startVideoJobForModel(input: {
  model: import("@/lib/video-models").VideoModelConfig;
  prompt: string;
  seconds: number;
  reference?: StudioAttachment;
  /** Every image the user attached, in the order they should appear as scenes. */
  references?: StudioAttachment[];
  uid?: string | null;
  quality?: QualityLevel;
  /** Force (or explicitly skip) the presenter engine for this render. */
  presenter?: boolean | null;
  requestId?: string | null;
}): Promise<VideoSegment[]> {
  // Normal text-to-video is the default. The presenter/avatar engine only runs
  // when the caller explicitly asked for it (Avatar/Presenter mode) — a plain
  // AI video request is never silently routed into the presenter pipeline.
  if (input.presenter === true) {
    return startPresenterSegments({
      prompt: input.prompt,
      seconds: input.seconds,
      resolution: input.model.resolution === "1080p" ? "1080p" : "720p",
      reference: input.reference,
      ...(input.requestId ? { requestId: input.requestId } : {}),
    });
  }
  if (input.model.provider === "kyma") {
    const kyma = await import("@/lib/kyma.server");
    // A model can be configured against an engine whose credentials are not
    // installed. Rather than failing every render, fall through to the engine
    // that *is* configured — the customer-facing model, price and duration are
    // unchanged, only the internal renderer differs.
    if (!kyma.kymaConfigured()) {
      console.warn("[studio] primary video engine not configured — using the fallback engine");
      return startVeoJob({
        prompt: input.prompt,
        resolution: input.model.resolution === "1080p" ? "1080p" : "720p",
        seconds: input.seconds,
        reference: input.reference,
        references: input.references,
        uid: input.uid,
        quality: input.quality,
      });
    }
    const plan = kyma.planKymaSegments(input.model, input.prompt, input.seconds);
    const segments: VideoSegment[] = [];
    for (const [index, shot] of plan.entries()) {
      const { operation, model } = await kyma.startKymaJob({
        model: input.model,
        prompt: shot.prompt,
        seconds: shot.seconds,
        reference: index === 0 ? input.reference : undefined,
        uid: input.uid,
      });
      segments.push({ operation, model, seconds: shot.seconds, provider: "kyma" });
    }
    return segments;
  }
  return startVeoJob({
    prompt: input.prompt,
    resolution: input.model.resolution === "1080p" ? "1080p" : "720p",
    seconds: input.seconds,
    reference: input.reference,
    references: input.references,
    uid: input.uid,
    quality: input.quality,
  });
}

/**
 * Start a full-length video job. Longer requests (9s, 15s, 30s, 60s) are split
 * into continuation shots the model can actually render, all validated before
 * the first request goes out.
 */
export async function startVeoJob(input: {
  prompt: string;
  resolution: "720p" | "1080p";
  seconds: number;
  reference?: StudioAttachment;
  references?: StudioAttachment[];
  uid?: string | null;
  quality?: QualityLevel;
}): Promise<VideoSegment[]> {
  const { providerOrder, getVideoProviderConfig } = await import("@/lib/video-provider.server");
  const order = await providerOrder();
  let lastError: unknown = null;
  for (const provider of order) {
    try {
      if (provider === "kling") {
        const config = await getVideoProviderConfig();
        const kling = await import("@/lib/kling.server");
        const plan = kling.planKlingSegments(input.prompt, input.seconds);
        const segments: VideoSegment[] = [];
        for (const [index, shot] of plan.entries()) {
          const { operation, model } = await kling.startKlingClip({
            prompt: shot.prompt,
            seconds: shot.seconds,
            quality: input.quality ?? (input.resolution === "1080p" ? "2k" : "hd"),
            model: config.klingModel,
            reference: index === 0 ? input.reference : undefined,
            uid: input.uid,
          });
          segments.push({ operation, model, seconds: shot.seconds, provider: "kling" });
        }
        return segments;
      }
      return await startVeoSegments(input);
    } catch (error) {
      lastError = error;
      console.error(`[studio] provider ${provider} could not start the video job`, error);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Video generation is unavailable right now. Please try again shortly.");
}

/** Veo-specific kickoff (kept intact — the original behaviour). */
async function startVeoSegments(input: {
  prompt: string;
  resolution: "720p" | "1080p";
  seconds: number;
  reference?: StudioAttachment;
  references?: StudioAttachment[];
  uid?: string | null;
}): Promise<VideoSegment[]> {
  const { models } = await veoPreflight();
  // Each attached image becomes its own scene; shots are spread across them so
  // image 1 drives scene 1, image 2 scene 2 and so on.
  const scenes = (input.references ?? (input.reference ? [input.reference] : [])).filter((a) =>
    a.mimeType.startsWith("image/"),
  );
  const plan: VeoSegmentSpec[] = planSegments(input.prompt, input.seconds, {
    sceneCount: Math.max(1, scenes.length),
  });
  const segments: VideoSegment[] = [];
  for (const shot of plan) {
    const scene = scenes[shot.sceneIndex] ?? scenes[0];
    const { operation, model } = await startVeoClip({
      prompt: shot.prompt,
      resolution: input.resolution,
      seconds: shot.seconds,
      // Anchor each shot to the image that owns its scene (if any).
      reference: scene,
      models,
      uid: input.uid,
    });
    segments.push({ operation, model, seconds: shot.seconds, provider: "veo" });
  }
  return segments;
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
  /** One entry per rendered shot. Single-shot jobs have exactly one. */
  segments?: VideoSegment[];
  /** Complete original user prompt (never truncated). */
  promptFull?: string;
  /** True when the AI Agent compiled a provider-legal brief from a long prompt. */
  promptProcessed?: boolean;
  /** ISO timestamp the job was created (used for timeout detection). */
  createdAt?: string;
  /** True when the user's prompt asked for speech, music or sound effects. */
  wantsAudio?: boolean;
  /** Exact duration the user selected, in seconds (audit trail). */
  requestedSeconds?: number;
  /** Credits per second charged for this job's quality tier (audit trail). */
  creditRate?: number;
  /** True once credits have been finally settled or refunded for this job. */
  settled?: boolean;
  /** Finished library record, stored so a re-poll never re-uploads or re-bills. */
  resultJson?: string | null;
};

export async function saveVideoJob(uid: string, job: VideoJob): Promise<void> {
  await adminSetDoc(`users/${uid}/videoJobs/${job.id}`, {
    ...job,
    segments: JSON.stringify(
      job.segments ?? [{ operation: job.operation, model: "", seconds: job.seconds }],
    ),
    createdAt: job.createdAt ?? new Date().toISOString(),
    settled: job.settled === true,
  });
}

/** Mark a job finished so credits can never be settled or refunded twice. */
export async function settleVideoJob(uid: string, id: string, result?: unknown): Promise<void> {
  await adminSetDoc(`users/${uid}/videoJobs/${id}`, {
    settled: true,
    ...(result === undefined ? {} : { resultJson: JSON.stringify(result) }),
    settledAt: new Date().toISOString(),
  });
}

export async function readVideoJob(uid: string, id: string): Promise<VideoJob | null> {
  const doc = await adminGetDoc(`users/${uid}/videoJobs/${id}`);
  if (!doc?.operation) return null;
  let segments: VideoSegment[] = [];
  try {
    const parsed = typeof doc.segments === "string" ? JSON.parse(doc.segments) : [];
    if (Array.isArray(parsed)) {
      segments = parsed
        .filter((s) => s && typeof s.operation === "string")
        .map((s) => ({
          operation: String(s.operation),
          model: String(s.model ?? ""),
          seconds: Number(s.seconds) || 8,
          provider: s.provider === "kling" ? ("kling" as const) : ("veo" as const),
        }));
    }
  } catch {
    segments = [];
  }
  return {
    id,
    operation: String(doc.operation),
    title: String(doc.title ?? ""),
    quality: String(doc.quality ?? "hd"),
    credits: Number(doc.credits ?? 0),
    seconds: Number(doc.seconds ?? 5),
    kind: doc.kind === "edit" ? "edit" : "generate",
    wantsAudio: doc.wantsAudio === true,
    segments:
      segments.length > 0
        ? segments
        : [{ operation: String(doc.operation), model: "", seconds: Number(doc.seconds) || 8 }],
    createdAt: doc.createdAt ? String(doc.createdAt) : undefined,
    settled: doc.settled === true,
    resultJson: typeof doc.resultJson === "string" ? doc.resultJson : null,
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
  instrumental:
    "This is a full instrumental track with a clear melodic hook and no implied vocals.",
  sfx: "This is a short sound effect, not a musical arrangement: keep it simple and textural.",
};

export async function generateMusicBytes(input: {
  prompt: string;
  seconds: number;
  mode: MusicMode;
}) {
  const brief = MUSIC_STYLE_BRIEF[input.mode];
  return composeMusic(`${input.prompt}\n\n${brief}`, input.seconds, input.mode);
}
