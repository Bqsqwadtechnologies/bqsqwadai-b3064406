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
        .max(14_000_000)
        .refine((v) => v.startsWith("data:"), "Unsupported file"),
    }),
  )
  .max(4)
  .default([]);

const imageInput = auth.extend({
  prompt: z.string().trim().min(3).max(1200),
  quality: z.enum(["standard", "hd", "4k"]).default("standard"),
  attachments,
});

const videoInput = auth.extend({
  prompt: z.string().trim().min(3).max(1200),
  quality: z.enum(["hd", "4k"]).default("hd"),
  attachments,
});

const musicInput = auth.extend({
  prompt: z.string().trim().min(3).max(600),
  attachments,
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
  format: z.enum(["pdf", "docx", "txt", "md", "html", "csv"]).default("pdf"),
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
    const { runVideoStart } = await import("@/lib/studio-actions.server");
    return runVideoStart(data);
  });

export const checkStudioVideo = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => auth.extend({ jobId: z.string().min(6) }).parse(data))
  .handler(async ({ data }) => {
    const { runVideoCheck } = await import("@/lib/studio-actions.server");
    return runVideoCheck(data);
  });

export const generateStudioMusic = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => musicInput.parse(data))
  .handler(async ({ data }) => {
    const { runMusicGeneration } = await import("@/lib/studio-actions.server");
    return runMusicGeneration(data);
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