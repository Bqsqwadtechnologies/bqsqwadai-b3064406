/**
 * Server-only implementations behind the AI Studio server functions:
 * authenticate, charge credits, generate, store the file, record history.
 */
import { requireUid } from "@/lib/chat.server";
import { newId } from "@/lib/credits.server";
import {
  buildResume,
  chargeFeature,
  composeMusic,
  DOC_FORMATS,
  featureCredits,
  generateImageBytes,
  IMAGE_QUALITY,
  listGenerationHistory,
  pollVideoOperation,
  readVideoJob,
  readAttachments,
  recordGeneration,
  renderDocument,
  saveVideoJob,
  slugify,
  startVideoOperation,
  uploadGeneratedFile,
  writeCopy,
  type DocFormat,
  type GenerationRecord,
  type ImageQuality,
  type StudioAttachment,
  type VideoQuality,
} from "@/lib/studio.server";

const TEMPLATE_BRIEF: Record<string, string> = {
  custom: "Write the document exactly as the user describes.",
  report: "Structure it as a professional report: executive summary, findings, analysis, recommendations, conclusion.",
  letter: "Structure it as a formal letter with date placeholder, recipient block, body paragraphs and sign-off.",
  proposal: "Structure it as a business proposal: overview, problem, proposed solution, deliverables, timeline, pricing, next steps.",
  invoice: "Structure it as an invoice: parties, invoice number and date, itemised lines with amounts, subtotal, tax, total, payment terms.",
  "study-notes": "Structure it as revision notes: key concepts, clear explanations, worked examples and a short summary quiz.",
  certificate: "Structure it as a formal certificate of completion with recipient, achievement, date and signature lines.",
};

const DOC_SYSTEM =
  "You are a professional document writer for BQ Sqwad AI. Produce polished, well-structured content in light markdown " +
  "(use '#'/'##' headings and '- ' bullets, never tables or code fences). Be complete and specific — no placeholders " +
  "unless the user asked for a template.";

/* -------------------------------------------------------------------------- */
/* Image                                                                      */
/* -------------------------------------------------------------------------- */

export async function runImageGeneration(input: {
  idToken: string;
  prompt: string;
  quality: ImageQuality;
  attachments?: StudioAttachment[];
}): Promise<GenerationRecord> {
  const uid = await requireUid(input.idToken);
  const tier = IMAGE_QUALITY[input.quality];
  const credits = await chargeFeature({
    uid,
    featureId: tier.featureId,
    fallback: tier.fallback,
    note: `Image generation (${tier.label})`,
  });
  const bytes = await generateImageBytes(input.prompt, input.quality, input.attachments ?? []);
  const fileName = `${slugify(input.prompt)}-${input.quality}.png`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "image/png",
    bytes,
  });
  return recordGeneration(uid, {
    kind: "image",
    title: input.prompt.slice(0, 90),
    prompt: input.prompt,
    url,
    fileName,
    contentType: "image/png",
    sizeBytes: bytes.length,
    credits,
    option: tier.label,
  });
}

/* -------------------------------------------------------------------------- */
/* Video                                                                      */
/* -------------------------------------------------------------------------- */

export async function runVideoStart(input: {
  idToken: string;
  prompt: string;
  quality: VideoQuality;
  attachments?: StudioAttachment[];
}): Promise<{ jobId: string; credits: number }> {
  const uid = await requireUid(input.idToken);
  const featureId = input.quality === "4k" ? "video-4k" : "video-hd";
  const credits = await chargeFeature({
    uid,
    featureId,
    fallback: input.quality === "4k" ? 250 : 120,
    note: `Video generation (${input.quality.toUpperCase()})`,
  });
  const operation = await startVideoOperation(input.prompt, input.quality, input.attachments ?? []);
  const jobId = newId();
  await saveVideoJob(uid, {
    id: jobId,
    operation,
    prompt: input.prompt,
    quality: input.quality,
    credits,
  });
  return { jobId, credits };
}

export async function runVideoCheck(input: {
  idToken: string;
  jobId: string;
}): Promise<{ status: "pending" } | { status: "failed"; message: string } | { status: "ready"; record: GenerationRecord }> {
  const uid = await requireUid(input.idToken);
  const job = await readVideoJob(uid, input.jobId);
  if (!job) return { status: "failed", message: "That video job could not be found." };
  const result = await pollVideoOperation(job.operation);
  if (result.status !== "ready") return result;
  const fileName = `${slugify(job.prompt)}-${job.quality}.mp4`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "video/mp4",
    bytes: result.bytes,
  });
  const record = await recordGeneration(uid, {
    kind: "video",
    title: job.prompt.slice(0, 90),
    prompt: job.prompt,
    url,
    fileName,
    contentType: "video/mp4",
    sizeBytes: result.bytes.length,
    credits: job.credits,
    option: job.quality === "4k" ? "4K / Ultra" : "HD",
  });
  return { status: "ready", record };
}

/* -------------------------------------------------------------------------- */
/* Music                                                                      */
/* -------------------------------------------------------------------------- */

export async function runMusicGeneration(input: {
  idToken: string;
  prompt: string;
  attachments?: StudioAttachment[];
}): Promise<GenerationRecord> {
  const uid = await requireUid(input.idToken);
  const credits = await chargeFeature({
    uid,
    featureId: "music",
    fallback: 80,
    note: "Music generation",
  });
  const source = await readAttachments(
    input.attachments,
    "Describe the musical style, mood, tempo and instruments suggested by these files.",
  );
  const { spec, bytes } = await composeMusic(
    source ? `${input.prompt}\n\nReference material:\n${source}` : input.prompt,
  );
  const fileName = `${slugify(spec.title || input.prompt)}.wav`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "audio/wav",
    bytes,
  });
  return recordGeneration(uid, {
    kind: "music",
    title: spec.title || input.prompt.slice(0, 90),
    prompt: input.prompt,
    url,
    fileName,
    contentType: "audio/wav",
    sizeBytes: bytes.length,
    credits,
    option: `${Math.round(spec.tempo || 96)} BPM${spec.mood ? ` · ${spec.mood}` : ""}`,
  });
}

/* -------------------------------------------------------------------------- */
/* PDF                                                                        */
/* -------------------------------------------------------------------------- */

export async function runPdfGeneration(input: {
  idToken: string;
  title: string;
  content: string;
  template: string;
  expand: boolean;
  attachments?: StudioAttachment[];
}): Promise<GenerationRecord> {
  const uid = await requireUid(input.idToken);
  const credits = await chargeFeature({
    uid,
    featureId: "pdf",
    fallback: 25,
    note: `PDF generation (${input.template})`,
  });
  const source = await readAttachments(input.attachments);
  const brief = [input.content, source && `Attached source files:\n${source}`]
    .filter(Boolean)
    .join("\n\n");
  const markdown =
    input.expand || brief.trim().length < 40
      ? await writeCopy(
          DOC_SYSTEM,
          `Document title: ${input.title}\n${TEMPLATE_BRIEF[input.template] ?? TEMPLATE_BRIEF.custom}\n\nSource material / brief:\n${brief || input.title}`,
        )
      : brief;
  const bytes = renderDocument({ format: "pdf", title: input.title, markdown });
  const fileName = `${slugify(input.title)}.pdf`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "application/pdf",
    bytes,
  });
  return recordGeneration(uid, {
    kind: "pdf",
    title: input.title,
    prompt: input.content.slice(0, 400),
    url,
    fileName,
    contentType: "application/pdf",
    sizeBytes: bytes.length,
    credits,
    option: input.template,
  });
}

/* -------------------------------------------------------------------------- */
/* Resume                                                                     */
/* -------------------------------------------------------------------------- */

export async function runResumeGeneration(input: {
  idToken: string;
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
  attachments?: StudioAttachment[];
}): Promise<GenerationRecord> {
  const uid = await requireUid(input.idToken);
  const credits = await chargeFeature({
    uid,
    featureId: "resume",
    fallback: 20,
    note: "Resume generation",
  });
  const source = await readAttachments(
    input.attachments,
    "Extract the work history, education, skills and contact details from these files.",
  );
  const { bytes } = await buildResume({
    ...input,
    experience: [input.experience, source && `Extracted from attachments:\n${source}`]
      .filter(Boolean)
      .join("\n\n"),
    polish: input.polish || Boolean(source),
  });
  const fileName = `${slugify(input.fullName)}-resume.pdf`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "application/pdf",
    bytes,
  });
  return recordGeneration(uid, {
    kind: "resume",
    title: `${input.fullName} — Resume`,
    prompt: input.headline ?? "",
    url,
    fileName,
    contentType: "application/pdf",
    sizeBytes: bytes.length,
    credits,
    option: input.polish ? "AI polished" : "As entered",
  });
}

/* -------------------------------------------------------------------------- */
/* Any document                                                               */
/* -------------------------------------------------------------------------- */

export async function runDocumentGeneration(input: {
  idToken: string;
  title: string;
  content: string;
  format: DocFormat;
  instructions?: string;
  expand: boolean;
  attachments?: StudioAttachment[];
}): Promise<GenerationRecord> {
  const uid = await requireUid(input.idToken);
  const spec = DOC_FORMATS[input.format];
  const credits = await chargeFeature({
    uid,
    featureId: input.format === "pdf" ? "pdf" : "social-post",
    fallback: input.format === "pdf" ? 25 : 10,
    note: `Document generation (${spec.label})`,
  });
  const source = await readAttachments(input.attachments);
  const brief = [input.content, source && `Attached source files:\n${source}`]
    .filter(Boolean)
    .join("\n\n");
  const markdown =
    input.expand || brief.trim().length < 40
      ? await writeCopy(
          DOC_SYSTEM,
          `Document title: ${input.title}\nOutput format: ${spec.label}\n${input.instructions ?? ""}\n\nSource material / brief:\n${brief || input.title}`,
        )
      : brief;
  const bytes = renderDocument({ format: input.format, title: input.title, markdown });
  const fileName = `${slugify(input.title)}.${spec.ext}`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: spec.contentType,
    bytes,
  });
  return recordGeneration(uid, {
    kind: "document",
    title: input.title,
    prompt: input.content.slice(0, 400),
    url,
    fileName,
    contentType: spec.contentType,
    sizeBytes: bytes.length,
    credits,
    option: spec.label,
  });
}

/* -------------------------------------------------------------------------- */
/* History + prices                                                           */
/* -------------------------------------------------------------------------- */

export async function runHistory(input: { idToken: string }): Promise<GenerationRecord[]> {
  const uid = await requireUid(input.idToken);
  return listGenerationHistory(uid);
}

export async function runPrices(): Promise<Record<string, number>> {
  const entries: Array<[string, number]> = [
    ["image-basic", 20],
    ["image-hd", 40],
    ["image-4k", 80],
    ["video-hd", 120],
    ["video-4k", 250],
    ["music", 80],
    ["pdf", 25],
    ["resume", 20],
    ["social-post", 10],
  ];
  const out: Record<string, number> = {};
  for (const [id, fallback] of entries) {
    try {
      out[id] = await featureCredits(id, fallback);
    } catch {
      out[id] = fallback;
    }
  }
  return out;
}