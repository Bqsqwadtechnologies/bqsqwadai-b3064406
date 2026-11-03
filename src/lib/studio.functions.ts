/**
 * AI Studio server functions. Thin wrappers only — every helper lives in
 * `studio.server.ts` so the server-fn splitter never loses a sibling.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const auth = z.object({ idToken: z.string().min(20) });

/** Files the user attached to the request (reference photo, brief, old CV…). */
const attachments = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(180),
      mimeType: z.string().trim().min(3).max(120),
      dataUrl: z
        .string()
        .max(20_000_000)
        .refine((v) => v.startsWith("data:"), "Unsupported file"),
    }),
  )
  .max(100) // Increased to allow dynamic limit based on credits
  .default([]);

/** Video accepts up to 10 scene images, one per scene of the sequence. */
const sceneAttachments = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(180),
      mimeType: z.string().trim().min(3).max(120),
      dataUrl: z
        .string()
        .max(14_000_000)
        .refine((v) => v.startsWith("data:"), "Unsupported file"),
    }),
  )
  .max(10)
  .default([]);

const imageInput = auth.extend({
  prompt: z.string().trim().min(3).max(1200),
  quality: z.enum(["standard", "hd", "4k"]).default("standard"),
  attachments,
});

const videoInput = auth.extend({
  // BQ supports long cinematic briefs; the provider-side instruction is
  // compiled server-side (see video-prompt.server.ts).
  prompt: z.string().trim().min(3).max(50_000),
  quality: z.enum(["standard", "hd", "2k", "4k"]).default("hd"),
  seconds: z.number().min(4).max(60).default(8),
  modelId: z.string().trim().min(2).max(60).optional(),
  requestId: z.string().trim().min(6).max(80).optional(),
  /** Presenter-avatar rendering (default true — scriptless prompts included). */
  presenter: z.boolean().optional(),
  attachments: sceneAttachments,
});

const musicInput = auth.extend({
  prompt: z.string().trim().min(3).max(600),
  mode: z.enum(["song", "background", "instrumental", "sfx"]).default("song"),
  seconds: z.number().min(5).max(180).default(30),
  quality: z.enum(["standard", "hd", "2k", "4k"]).default("standard"),
  attachments,
});

const singleImage = z.object({
  name: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(3).max(120),
  dataUrl: z
    .string()
    .max(14_000_000)
    .refine((v) => v.startsWith("data:"), "Unsupported file"),
});

const imageEditInput = auth.extend({
  operation: z.enum([
    "remove-background",
    "replace-background-text",
    "replace-background-image",
    "enhance",
    "remove-object",
    "replace-object",
  ]),
  detail: z.string().trim().max(600).default(""),
  quality: z.enum(["standard", "hd", "2k", "4k"]).default("standard"),
  image: singleImage,
  backgroundImage: singleImage.optional(),
});

/* Video EDITING (an existing uploaded video) — priced separately from video
 * generation. Duration and cost are derived server-side from the stored file. */
const editFrame = z.object({
  name: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(3).max(120),
  dataUrl: z
    .string()
    .max(2_000_000)
    .refine((v) => v.startsWith("data:"), "Unsupported file"),
});

const uploadTargetInput = auth.extend({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(3).max(120),
  sizeBytes: z
    .number()
    .min(1)
    .max(500 * 1024 * 1024),
});

const registerSourceInput = auth.extend({
  sourceId: z.string().trim().min(6).max(80),
  width: z.number().min(1).max(16_000).optional(),
  height: z.number().min(1).max(16_000).optional(),
  /** Browser-measured duration — authoritative over the stored placeholder. */
  seconds: z.number().min(1).max(3600).optional(),
});


const videoEditInput = auth.extend({
  sourceId: z.string().trim().min(6).max(80),
  operation: z.enum([
    "replace-background-text",
    "replace-background-video",
    "generate-background",
    "remove-object",
    "enhance-scene",
    "auto-edit",
  ]),
  detail: z.string().trim().max(600).default(""),
  quality: z.enum(["standard", "hd", "2k", "4k"]).default("hd"),
  requestId: z.string().trim().min(6).max(80),
  /** Trim window (seconds) the user selected; defaults to the whole clip. */
  trimStart: z.number().min(0).max(3600).optional(),
  trimEnd: z.number().min(1).max(3600).optional(),
  /** One reference frame per processing pass, extracted in the browser. */
  frames: z.array(editFrame).min(1).max(40),
  backgroundFrame: editFrame.optional(),
});


const pdfInput = auth.extend({
  title: z.string().trim().min(2).max(140),
  content: z.string().trim().max(20_000).default(""),
  template: z
    .enum(["custom", "report", "letter", "proposal", "invoice", "study-notes", "certificate"])
    .default("custom"),
  expand: z.boolean().default(true),
  attachments,
});

const resumeInput = auth.extend({
  fullName: z.string().trim().min(2).max(120),
  headline: z.string().trim().max(160).optional(),
  email: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(60).optional(),
  location: z.string().trim().max(120).optional(),
  links: z.string().trim().max(200).optional(),
  summary: z.string().trim().max(2000).optional(),
  experience: z.string().trim().max(6000).optional(),
  education: z.string().trim().max(3000).optional(),
  skills: z.string().trim().max(2000).optional(),
  polish: z.boolean().default(true),
  attachments,
});

const documentInput = auth.extend({
  title: z.string().trim().min(2).max(140),
  content: z.string().trim().max(20_000).default(""),
  format: z.enum(["pdf", "docx", "xlsx", "txt", "md", "html", "csv"]).default("pdf"),
  instructions: z.string().trim().max(1200).optional(),
  expand: z.boolean().default(true),
  attachments,
});

export const generateStudioImage = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => imageInput.parse(data))
  .handler(async ({ data }) => {
    const { runImageGeneration } = await import("@/lib/studio-actions.server");
    return runImageGeneration(data);
  });

export const startStudioVideo = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => videoInput.parse(data))
  .handler(async ({ data }) => {
    const { runVideoGenerate } = await import("@/lib/studio-actions.server");
    return runVideoGenerate(data);
  });

export const checkStudioVideo = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.extend({ jobId: z.string().min(6) }).parse(data))
  .handler(async ({ data }) => {
    const { runVideoJobCheck } = await import("@/lib/studio-actions.server");
    return runVideoJobCheck(data);
  });

export const generateStudioMusic = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => musicInput.parse(data))
  .handler(async ({ data }) => {
    const { runMusicStudio } = await import("@/lib/studio-actions.server");
    return runMusicStudio(data);
  });

export const editStudioImage = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => imageEditInput.parse(data))
  .handler(async ({ data }) => {
    const { runImageEdit } = await import("@/lib/studio-actions.server");
    return runImageEdit(data);
  });

export const createVideoUploadTarget = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => uploadTargetInput.parse(data))
  .handler(async ({ data }) => {
    const { runCreateVideoUploadTarget } = await import("@/lib/video-edit.server");
    return runCreateVideoUploadTarget(data);
  });

export const registerVideoSource = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => registerSourceInput.parse(data))
  .handler(async ({ data }) => {
    const { runRegisterVideoSource } = await import("@/lib/video-edit.server");
    return runRegisterVideoSource(data);
  });

export const startStudioVideoEdit = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => videoEditInput.parse(data))
  .handler(async ({ data }) => {
    const { runVideoEditStart } = await import("@/lib/video-edit.server");
    return runVideoEditStart(data);
  });

export const checkStudioVideoEdit = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.extend({ jobId: z.string().min(6) }).parse(data))
  .handler(async ({ data }) => {
    const { runVideoEditCheck } = await import("@/lib/video-edit.server");
    return runVideoEditCheck(data);
  });

export const getStudioQualityPricing = createServerFn({ method: "GET" }).handler(async () => {
  const { runQualityPricing } = await import("@/lib/studio-actions.server");
  return runQualityPricing();
});

/**
 * Active video models and their credit rates — the single source the Video
 * Studio UI reads. Provider names and provider model ids are never exposed.
 */
export const getStudioVideoModels = createServerFn({ method: "GET" }).handler(async () => {
  const { getVideoModels } = await import("@/lib/video-catalog.server");
  const { activeVideoModels, toPublicVideoModel, CREDIT_USD_VALUE } =
    await import("@/lib/video-models");
  const models = activeVideoModels(await getVideoModels()).map(toPublicVideoModel);
  return { models, creditUsdValue: CREDIT_USD_VALUE };
});

export const generateStudioPdf = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => pdfInput.parse(data))
  .handler(async ({ data }) => {
    const { runPdfGeneration } = await import("@/lib/studio-actions.server");
    return runPdfGeneration(data);
  });

export const generateStudioResume = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => resumeInput.parse(data))
  .handler(async ({ data }) => {
    const { runResumeGeneration } = await import("@/lib/studio-actions.server");
    return runResumeGeneration(data);
  });

export const generateStudioDocument = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => documentInput.parse(data))
  .handler(async ({ data }) => {
    const { runDocumentGeneration } = await import("@/lib/studio-actions.server");
    return runDocumentGeneration(data);
  });

export const listMyGenerations = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.parse(data))
  .handler(async ({ data }) => {
    const { runHistory } = await import("@/lib/studio-actions.server");
    return runHistory(data);
  });

export const getStudioPrices = createServerFn({ method: "GET" }).handler(async () => {
  const { runPrices } = await import("@/lib/studio-actions.server");
  return runPrices();
});
