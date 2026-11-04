/**
 * Server-only implementations behind the AI Studio server functions:
 * authenticate, charge credits, generate, store the file, record history.
 */
import { requireUid } from "@/lib/chat.server";
import { getBalance, getPricing, newId, spendCredits, refundCredits, recordProviderUsage } from "@/lib/credits.server";
import { enforceRateLimit } from "@/lib/guard.server";
import {
  buildResume,
  chargeFeature,
  composeMusic,
  DOC_FORMATS,
  generateImageBytes,
  IMAGE_QUALITY,
  listGenerationHistory,
  pollVideoOperation,
  readVideoJob,
  readAttachments,
  recordGeneration,
  renderDocument,
  saveVideoJob,
  settleVideoJob,
  slugify,
  startVideoJobForModel,
  uploadGeneratedFile,
  writeCopy,
  imageAttachments,
  type DocFormat,
  type GenerationRecord,
  type ImageQuality,
  type StudioAttachment,
  type VideoQuality,
} from "@/lib/studio.server";

/** A render that has not finished within this window is treated as timed out. */
const VIDEO_JOB_TIMEOUT_MS = 20 * 60_000;

const TEMPLATE_BRIEF: Record<string, string> = {
  custom: "Write the document exactly as the user describes.",
  report:
    "Structure it as a professional report: executive summary, findings, analysis, recommendations, conclusion.",
  letter:
    "Structure it as a formal letter with date placeholder, recipient block, body paragraphs and sign-off.",
  proposal:
    "Structure it as a business proposal: overview, problem, proposed solution, deliverables, timeline, pricing, next steps.",
  invoice:
    "Structure it as an invoice: parties, invoice number and date, itemised lines with amounts, subtotal, tax, total, payment terms.",
  "study-notes":
    "Structure it as revision notes: key concepts, clear explanations, worked examples and a short summary quiz.",
  certificate:
    "Structure it as a formal certificate of completion with recipient, achievement, date and signature lines.",
};

const DOC_SYSTEM =
  "You are a professional document writer for BQ Sqwad AI. Produce polished, well-structured content in light markdown " +
  "(use '#'/'##' headings and '- ' bullets, never tables or code fences). Be complete and specific — no placeholders " +
  "unless the user asked for a template.";

async function enforceFreeDailyGeneration(uid: string, kind: "imageGenerations" | "fileGenerations"): Promise<boolean> {
  const balance = await getBalance(uid);
  if (balance.plan === "admin") return false;
  const paidBalance = balance.permanent + balance.subscription;
  if (balance.daily >= 1 || paidBalance <= 0) {
    const { spendDailyFreeCredit } = await import("@/lib/credits.server");
    await spendDailyFreeCredit({
      uid,
      feature: kind,
      note: kind === "imageGenerations" ? "Daily free image generation" : "Daily free file generation",
    });
    return true;
  }
  return false;
}

async function enforceFreeDailyUpload(uid: string, count = 1) {
  if (count <= 0) return;
  const balance = await getBalance(uid);
  if (balance.plan === "admin") return;
  const paidBalance = balance.permanent + balance.subscription;
  const { chargeForGeneration } = await import("@/lib/token-pricing.server");
  const chargePaidUploads = async (paidCount: number) => {
    if (paidCount <= 0) return;
    const { credits: perUpload } = await chargeForGeneration("chat.background_upload");
    await spendCredits({
      uid, feature: "chat.background_upload", credits: perUpload * paidCount,
      type: "usage", note: paidCount === 1 ? "File upload" : "File uploads",
    });
  };
  if (balance.daily >= 1) {
    if (count > 1 && paidBalance <= 0) {
      throw new Error("Your daily free credit covers one file upload. Buy credits to upload more files.");
    }
    const { spendDailyFreeCredit } = await import("@/lib/credits.server");
    await spendDailyFreeCredit({ uid, feature: "chat.background_upload", note: "Daily free file upload" });
    await chargePaidUploads(count - 1);
    return;
  }
  if (paidBalance > 0) {
    await chargePaidUploads(count);
    return;
  }
  const { spendDailyFreeCredit } = await import("@/lib/credits.server");
  await spendDailyFreeCredit({ uid, feature: "chat.background_upload", note: "Daily free file upload" });
}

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
  const balance = await getBalance(uid);

  if ((input.attachments?.length ?? 0) > 0) await enforceFreeDailyUpload(uid, input.attachments?.length ?? 0);
  const { planIncludesUsage, priceProviderTokens } = await import("@/lib/usage-billing.server");
  const { chargeForGeneration } = await import("@/lib/token-pricing.server");
  const feature = (await getPricing()).features.find((f) => f.id === tier.featureId);
  if (feature?.enabled === false) throw new Error("This feature is disabled.");
  await enforceRateLimit(`studio-${tier.featureId}`, uid, 20, 60_000);
  const dailyIncluded = await enforceFreeDailyGeneration(uid, "imageGenerations");
  const included = dailyIncluded || await planIncludesUsage(uid, tier.featureId);
  const { featurePrice } = await import("@/lib/feature-pricing.server");
  const priceTier = input.quality === "standard" ? "medium.square" : "high.rectangle";
  const { credits: fixedPrice } = await chargeForGeneration(`image.generate.${priceTier}`);
  const requestId = newId();
  let reserved = 0;
  let credits = 0;
  let bytes: Uint8Array;
  if (!included && balance.plan !== "admin") {
    await spendCredits({ uid, feature: `${tier.featureId}.reserve`, credits: fixedPrice, requestId, type: "usage", note: "Image generation reservation" });
    reserved = fixedPrice;
  }
  try {
    const generated = await generateImageBytes(input.prompt, input.quality, input.attachments ?? []);
    bytes = generated.bytes;
    const measured = await priceProviderTokens({
      model: "gpt-image-2.5-sunburst",
      provider: "openai",
      feature: tier.featureId,
      planId: balance.plan,
      inputTokens: generated.usage.inputTokens,
      inputImageTokens: generated.usage.inputImageTokens,
      outputTokens: generated.usage.outputTokens,
      outputImageTokens: generated.usage.outputImageTokens,
    }).catch(() => ({
      providerCostUsd: 0,
      credits: Math.max(0, generated.usage.inputTokens - generated.usage.inputImageTokens) * 0.0002916667
        + generated.usage.inputImageTokens * 0.0004666667
        + generated.usage.outputImageTokens * 0.00175,
    }));
    const measuredCredits = Number(measured.credits || 0);
    if (!Number.isFinite(measuredCredits) || measuredCredits < 0 ||
        generated.usage.inputTokens + generated.usage.outputTokens <= 0) {
      throw new Error("Image provider token usage is missing; refusing an unmetered generation.");
    }
    if (!included && balance.plan !== "admin") {
      if (measuredCredits > reserved) {
        const additional = measuredCredits - reserved;
        await spendCredits({ uid, feature: `${tier.featureId}.token_usage`, credits: additional, requestId, type: "usage", note: "Image generation measured token usage" });
      } else if (reserved > measuredCredits) {
        await refundCredits({ uid, credits: reserved - measuredCredits, feature: tier.featureId, reference: requestId, note: "Image generation reservation adjusted to measured token usage" });
      }
    }
    credits = included || balance.plan === "admin" ? 0 : measuredCredits;
    reserved = 0;
    await recordProviderUsage({ uid, requestId, feature: tier.featureId, inputTokens: generated.usage.inputTokens, outputTokens: generated.usage.outputTokens, cachedInputTokens: 0, model: "gpt-image-2.5-sunburst", provider: "openai", estimatedApiCostUsd: measured.providerCostUsd, creditsCharged: credits, creditsBefore: balance.total, creditsAfter: (await getBalance(uid)).total, freeRequest: included, adminBypass: balance.plan === "admin", status: "completed" });
  } catch (error) {
    if (reserved > 0) await refundCredits({ uid, credits: reserved, feature: tier.featureId, reference: requestId, note: "Image failed; reservation returned" });
    if (dailyIncluded) await (await import("@/lib/credits.server")).refundDailyFreeCredit({ uid, feature: tier.featureId });
    throw error;
  }
  try {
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
  } catch (error) {
    if (credits > 0) await refundCredits({ uid, credits, feature: tier.featureId, reference: requestId, note: "Image upload failed; generation charge refunded." }).catch(() => {});
    if (dailyIncluded) await (await import("@/lib/credits.server")).refundDailyFreeCredit({ uid, feature: tier.featureId }).catch(() => {});
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* Video                                                                      */
/* -------------------------------------------------------------------------- */

export async function runVideoStart(input: {
  idToken: string;
  prompt: string;
  quality: string;
  attachments?: any[];
  presenter?: boolean;
}): Promise<{ jobId: string; credits: number }> {
  const uid = await requireUid(input.idToken);
  const { runHeygenStart } = await import("@/lib/heygen-actions.server");
  const { normaliseVideoQualityTier } = await import("@/lib/video-pricing");
  const quality = normaliseVideoQualityTier(input.quality);
  
  // Map standard video quality to HeyGen quality
  const heygenQuality = quality === "4k" ? "4k" : quality === "2k" ? "2k" : quality === "hd" ? "1080p" : "standard";
  
  const balance = await getBalance(uid);
  if ((input.attachments?.length ?? 0) > 0) await enforceFreeDailyUpload(uid);

  const result = await runHeygenStart({
    idToken: input.idToken,
    typeId: input.presenter === false ? "video-agent" : "avatar-iii",
    quality: heygenQuality as any,
    aspect: "landscape" as any,
    text: input.prompt,
  });


  return { jobId: result.jobId, credits: result.estimatedCredits };
}

export async function runVideoCheck(input: {
  idToken: string;
  jobId: string;
}): Promise<
  | { status: "pending" }
  | { status: "failed"; message: string }
  | { status: "ready"; record: GenerationRecord }
> {
  const uid = await requireUid(input.idToken);
  const job = await readVideoJob(uid, input.jobId);
  if (!job) return { status: "failed", message: "That video job could not be found." };
  const { runHeygenCheck } = await import("@/lib/heygen-actions.server");
  return runHeygenCheck({ idToken: input.idToken, jobId: input.jobId });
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
  const balance = await getBalance(uid);
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  if ((input.attachments?.length ?? 0) > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

  const credits = await chargeFeature({
    uid,
    featureId: "music",
    note: "Music generation",
  });
  try {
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
  } catch (error) {
    await refundCredits({ uid, credits, feature: "music", reference: newId(), note: "Music generation failed before a downloadable result was delivered." }).catch(() => {});
    throw error;
  }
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
  const balance = await getBalance(uid);
  if ((input.attachments?.length ?? 0) > 0) await enforceFreeDailyUpload(uid, input.attachments?.length ?? 0);
  const dailyIncluded = await enforceFreeDailyGeneration(uid, "fileGenerations");

  const credits = dailyIncluded ? 0 : await chargeFeature({
    uid,
    featureId: "pdf",
    note: `PDF generation (${input.template})`,
    modelId: "gpt-5.6-luna",
  });
  try {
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
    return await recordGeneration(uid, {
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
  } catch (error) {
    if (dailyIncluded) await (await import("@/lib/credits.server")).refundDailyFreeCredit({ uid, feature: "runPdfGeneration" }).catch(() => {});
    // PDF charges are returned when generation, storage, or history recording fails.
    await refundCredits({
      uid,
      credits,
      feature: "pdf",
      reference: newId(),
      note: "PDF generation failed before a downloadable result was delivered.",
    }).catch(() => {});
    throw error;
  }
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
  const balance = await getBalance(uid);
  if ((input.attachments?.length ?? 0) > 0) await enforceFreeDailyUpload(uid, input.attachments?.length ?? 0);
  const dailyIncluded = await enforceFreeDailyGeneration(uid, "fileGenerations");

  const credits = dailyIncluded ? 0 : await chargeFeature({
    uid,
    featureId: "resume",
    note: "Resume generation",
    modelId: "gpt-5.6-luna",
  });
  try {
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
  } catch (error) {
    if (dailyIncluded) await (await import("@/lib/credits.server")).refundDailyFreeCredit({ uid, feature: "runResumeGeneration" }).catch(() => {});
    await refundCredits({ uid, credits, feature: "resume", reference: newId(), note: "Resume generation failed before a downloadable result was delivered." }).catch(() => {});
    throw error;
  }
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
  const dailyIncluded = await enforceFreeDailyGeneration(uid, "fileGenerations");
  const spec = DOC_FORMATS[input.format];
  const balance = await getBalance(uid);
  if ((input.attachments?.length ?? 0) > 0) await enforceFreeDailyUpload(uid, input.attachments?.length ?? 0);

  const credits = dailyIncluded ? 0 : await chargeFeature({
    uid,
    featureId: input.format === "pdf" ? "pdf" : `file_generation_${input.format}`,
    note: `Document generation (${spec.label})`,
    modelId: "gpt-5.6-luna",
  });
  try {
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
  } catch (error) {
    if (dailyIncluded) await (await import("@/lib/credits.server")).refundDailyFreeCredit({ uid, feature: "runDocumentGeneration" }).catch(() => {});
    await refundCredits({ uid, credits, feature: input.format === "pdf" ? "pdf" : `file_generation_${input.format}`, reference: newId(), note: "Document generation failed before a downloadable result was delivered." }).catch(() => {});
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* History + prices                                                           */
/* -------------------------------------------------------------------------- */

export async function runHistory(input: { idToken: string }): Promise<GenerationRecord[]> {
  const uid = await requireUid(input.idToken);
  return listGenerationHistory(uid);
}

export async function runPrices(): Promise<Record<string, number>> {
  const { featurePrice } = await import("@/lib/feature-pricing.server");
  const { listGenerationRules } = await import("@/lib/token-pricing.server");
  const entries: Array<[string, string]> = [
    ["image-basic", "image_generation"],
    ["image-hd", "image_generation"],
    ["image-4k", "image_generation"],
    ["music", "music"],
    ["pdf", "pdf"],
    ["resume", "resume"],
    ["social-post", "file_generation"],
    ["logo", "file_generation_logo"],
    ["banner", "file_generation_banner"],
    ["docx", "file_generation_docx"],
    ["csv", "file_generation_csv"],
    ["txt", "file_generation_txt"],
    ["md", "file_generation_md"],
    ["html", "file_generation_html"],
  ];
  const out: Record<string, number> = {};
  for (const [id, feature] of entries) {
    try {
      out[id] = await featurePrice(feature);
    } catch (error) {
      if (!(error instanceof Error) || !["price_not_configured", "pricing_units_required"].includes(error.message)) throw error;
    }
  }
  const rules = await listGenerationRules();
  const video = rules.filter((rule) => rule.operation === "video.generate" && rule.status === "active")
    .sort((a, b) => b.version - a.version)[0];
  if (video && ["second", "minute"].includes(video.unit)) {
    const perSecond = video.unit === "second" ? video.creditsPerUnit : video.creditsPerUnit / 60;
    out["video-hd"] = perSecond;
    out["video-4k"] = perSecond;
  }
  const musicRender = rules.filter((rule) => rule.operation === "music.render" && rule.status === "active")
    .sort((a, b) => b.version - a.version)[0];
  if (musicRender && ["second", "minute"].includes(musicRender.unit)) {
    out["music-render-per-second"] = musicRender.unit === "second" ? musicRender.creditsPerUnit : musicRender.creditsPerUnit / 60;
  }
  return out;
}
/* -------------------------------------------------------------------------- */
/* Professional image editing                                                */
/* -------------------------------------------------------------------------- */

import {
  musicRate,
  videoEditRate,
  timedCost,
  QUALITY_LABEL,
  type QualityLevel,
} from "@/lib/quality-pricing";
import {
  editImageBytes,
  generateMusicBytes,
  qualityLabel,
  videoEditInstruction,
  type EditImageOperation,
  type EditVideoOperation,
  type MusicMode,
} from "@/lib/studio.server";

export async function runImageEdit(input: {
  idToken: string;
  operation: EditImageOperation;
  detail: string;
  quality: QualityLevel;
  image: StudioAttachment;
  backgroundImage?: StudioAttachment;
}): Promise<GenerationRecord> {
  const uid = await requireUid(input.idToken);
  const balance = await getBalance(uid);
  await enforceFreeDailyUpload(uid, 1 + (input.backgroundImage ? 1 : 0));
  const dailyIncluded = await enforceFreeDailyGeneration(uid, "imageGenerations");
  const { featurePrice } = await import("@/lib/feature-pricing.server");
  const { priceProviderTokens } = await import("@/lib/usage-billing.server");
  const reservePrice = dailyIncluded || balance.plan === "admin"
    ? 0
    : await featurePrice("image_edit", 0, undefined, input.quality);
  const requestId = newId();
  let reserved = 0;
  let credits = 0;
  let bytes: Uint8Array;
  try {
    if (reservePrice > 0) {
      await spendCredits({ uid, feature: `image-edit-${input.quality}.reserve`, credits: reservePrice, requestId, type: "usage", note: `Image edit reservation: ${input.operation}` });
      reserved = reservePrice;
    }
    const edited = await editImageBytes({
      image: input.image,
      operation: input.operation,
      detail: input.detail,
      quality: input.quality,
      backgroundImage: input.backgroundImage,
    });
    bytes = edited.bytes;
    const measured = await priceProviderTokens({
      model: "gpt-image-2.5-sunburst",
      provider: "openai",
      feature: "image_edit",
      planId: balance.plan,
      inputTokens: edited.usage.inputTokens,
      inputImageTokens: edited.usage.inputImageTokens,
      outputTokens: edited.usage.outputTokens,
      outputImageTokens: edited.usage.outputImageTokens,
    });
    const measuredCredits = Number(measured.credits || 0);
    if (!Number.isFinite(measuredCredits) || measuredCredits < 0 ||
        edited.usage.inputTokens + edited.usage.outputTokens <= 0) {
      throw new Error("Image edit provider token usage is missing; refusing an unmetered edit.");
    }
    if (balance.plan !== "admin" && !dailyIncluded) {
      if (measuredCredits > reserved) {
        await spendCredits({
          uid,
          feature: `image-edit-${input.quality}.token_usage`,
          credits: measuredCredits - reserved,
          requestId,
          type: "usage",
          note: "Image edit measured token usage",
        });
      } else if (reserved > measuredCredits) {
        await refundCredits({
          uid,
          credits: reserved - measuredCredits,
          feature: `image-edit-${input.quality}`,
          reference: requestId,
          note: "Image edit reservation adjusted to measured token usage",
        });
      }
    }
    credits = dailyIncluded || balance.plan === "admin" ? 0 : measuredCredits;
    reserved = 0;
    await recordProviderUsage({
      uid, requestId, feature: "image_edit",
      inputTokens: edited.usage.inputTokens, outputTokens: edited.usage.outputTokens,
      cachedInputTokens: 0, model: "gpt-image-2.5-sunburst", provider: "openai",
      estimatedApiCostUsd: measured.providerCostUsd, creditsCharged: credits,
      creditsBefore: balance.total, creditsAfter: (await getBalance(uid)).total,
      freeRequest: dailyIncluded, adminBypass: balance.plan === "admin", status: "completed",
    });
  } catch (error) {
    if (reserved > 0) await refundCredits({ uid, credits: reserved, feature: `image-edit-${input.quality}`, reference: requestId, note: "Image edit failed — reservation returned." }).catch(() => {});
    if (dailyIncluded) await (await import("@/lib/credits.server")).refundDailyFreeCredit({ uid, feature: "runImageEdit" }).catch(() => {});
    throw error;
  }
  try {
    const fileName = `${slugify(input.operation)}-${input.quality}.png`;
    const { url } = await uploadGeneratedFile({ uid, fileName, contentType: "image/png", bytes });
    return recordGeneration(uid, {
      kind: "image",
      title: `Image edit — ${input.operation.replace(/-/g, " ")}`,
      prompt: input.detail || input.operation,
      url,
      fileName,
      contentType: "image/png",
      sizeBytes: bytes.length,
      credits,
      option: `${QUALITY_LABEL[input.quality]} · edit`,
    });
  } catch (error) {
    if (dailyIncluded) await (await import("@/lib/credits.server")).refundDailyFreeCredit({ uid, feature: "runImageEdit" }).catch(() => {});
    await refundCredits({ uid, credits, feature: `image-edit-${input.quality}`, reference: newId(), note: "Image edit could not be saved; charge refunded." }).catch(() => {});
    throw error;
  }
}
/* -------------------------------------------------------------------------- */
/* Video generation (quality-tiered, timed pricing)                          */
/* -------------------------------------------------------------------------- */

export async function runVideoGenerate(input: {
  idToken: string;
  prompt: string;
  quality: QualityLevel;
  seconds: number;
  attachments?: StudioAttachment[];
  /** Approved BQ video model id from the central registry. */
  modelId?: string | null;
  /** Client-generated key so a double-tap cannot start (or charge) twice. */
  requestId?: string | null;
  /** Force presenter-avatar rendering (default), or opt out of it. */
  presenter?: boolean | null;
}): Promise<{ jobId: string; credits: number; notice: string | null }> {
  const uid = await requireUid(input.idToken);
  await enforceRateLimit("studio-video", uid, 12, 60_000);

  // One-shot guard: an identical submit within the TTL is rejected outright,
  // so a double-tap can never start two renders or spend twice.
  if (input.requestId) {
    const { claimOnce } = await import("@/lib/guard.server");
    const claimed = await claimOnce(`video-gen:${uid}`, input.requestId, 300_000);
    if (!claimed) {
      throw new Error("That video is already being generated. Please wait for it to finish.");
    }
  }

  const { getActiveVideoModel } = await import("@/lib/video-catalog.server");
  const {
    assertSelectableVideoDuration,
    normaliseVideoQualityTier,
    VIDEO_QUALITY_TIER_LABEL,
    formatVideoDuration,
  } = await import("@/lib/video-pricing");
  const model = await getActiveVideoModel(input.modelId ?? null);

  // Authoritative pricing: the quality tier sets the rate and the exact
  // selected duration sets the length. Numbers sent by the browser are never
  // trusted — the charge is always recalculated here from the live
  // administrator-controlled configuration.
  const { getGenerationPricing } = await import("@/lib/system-config.server");
  const liveVideo = (await getGenerationPricing()).video;
  const quality = normaliseVideoQualityTier(input.quality);
  const seconds = assertSelectableVideoDuration(input.seconds, liveVideo.maxSeconds);
  const { listGenerationRules } = await import("@/lib/token-pricing.server");
  const videoRule = (await listGenerationRules()).find((row) => row.operation === "video.generate" && row.status === "active");
  if (!videoRule || !["second", "minute"].includes(videoRule.unit)) {
    throw new Error("Configure video.generate as a per-second or per-minute rule in Admin Live Credit Pricing.");
  }
  const rate = videoRule.unit === "second" ? videoRule.creditsPerUnit : videoRule.creditsPerUnit / 60;
  const { featurePrice } = await import("@/lib/feature-pricing.server");
  const credits = await featurePrice("video_generation", seconds);

  const balance = await getBalance(uid);
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  if ((input.attachments?.length ?? 0) > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

  if (balance.total < credits) {
    throw new Error(
      `Insufficient credits — this generation requires ${credits} credits, but you have ${balance.total} credits.`,
    );
  }

  const jobId = newId();
  // Every attached image is a scene reference, in the order the user arranged them.
  const scenes = imageAttachments(input.attachments ?? []);
  const reference = scenes[0];

  // Long prompts: the full text is preserved on the job; the provider gets a
  // compiled, provider-legal instruction instead of a silent truncation.
  const { compileVideoPrompt } = await import("@/lib/video-prompt.server");
  const compiled = await compileVideoPrompt(input.prompt, seconds);

  // Speech, dialogue, music and prompt-fidelity directives: what the user asked
  // for is stated explicitly to the engine instead of being dropped.
  const { buildVideoInstruction, wantsAudio } = await import("@/lib/video-audio.server");
  const built = buildVideoInstruction(compiled.prompt);
  const audioRequested = wantsAudio(built.intent);

  // Reserve first, then call the provider: a provider failure refunds in full,
  // so a render can never happen without a matching charge (or vice versa).
  await spendCredits({
    uid,
    feature: `video-gen-${quality}`,
    credits,
    note: `Video generation (${VIDEO_QUALITY_TIER_LABEL[quality]}, ${formatVideoDuration(seconds)} × ${rate} credits/second) — job ${jobId}`,
    metadata: { jobId, quality, seconds, rate, credits, pricingSource: "Admin Live Credit Pricing", pricingRuleId: videoRule.id, pricingRuleVersion: videoRule.version },
  });

  let segments;
  try {
    segments = await startVideoJobForModel({
      model,
      prompt: built.instruction,
      seconds,
      reference,
      references: scenes,
      uid,
      quality,
      ...(input.presenter === undefined || input.presenter === null
        ? {}
        : { presenter: input.presenter }),
      ...(input.requestId ? { requestId: input.requestId } : {}),
    });
  } catch (error) {
    await refundCredits({
      uid,
      credits,
      feature: `video-gen-${quality}`,
      reference: jobId,
      note: "Video generation could not start",
    }).catch(() => {});
    throw error;
  }

  // Charge for what is actually rendered: the engine only accepts fixed clip
  // lengths, so a plan can come out shorter than requested. Anything not
  // rendered is refunded immediately, and we never charge above the reservation.
  const plannedSeconds = segments.reduce((total, segment) => total + segment.seconds, 0);
  let charged = credits;
  if (plannedSeconds > 0 && plannedSeconds < seconds) {
    const adjusted = Math.min(credits, timedCost(rate, plannedSeconds));
    const difference = Math.round((credits - adjusted) * 100) / 100;
    if (difference > 0) {
      await refundCredits({
        uid,
        credits: difference,
        feature: `video-gen-${quality}`,
        reference: jobId,
        note: `Duration adjustment: rendered ${plannedSeconds}s of ${seconds}s`,
      }).catch(() => {});
      charged = adjusted;
    }
  }

  await saveVideoJob(uid, {
    id: jobId,
    operation: segments[0]!.operation,
    title: input.prompt.slice(0, 120),
    quality,
    credits: charged,
    seconds: plannedSeconds || seconds,
    kind: "generate",
    segments,
    promptFull: input.prompt,
    promptProcessed: compiled.processed,
    wantsAudio: audioRequested,
    requestedSeconds: seconds,
    creditRate: rate,
  });
  return { jobId, credits: charged, notice: compiled.notice };
}

/** Shared poll handler for both generated and edited videos. */
export async function runVideoJobCheck(input: { idToken: string; jobId: string }): Promise<
  | { status: "pending"; phase: string; progress: number }
  | { status: "failed"; message: string }
  | {
      status: "ready";
      record: GenerationRecord;
      parts: number;
      seconds?: number;
      hasAudio?: boolean;
      notice?: string | null;
    }
> {
  const uid = await requireUid(input.idToken);
  const job = await readVideoJob(uid, input.jobId);
  if (!job) return { status: "failed", message: "That video job could not be found." };

  // Already finished: replay the stored outcome. A re-poll (tab reopened, a
  // second device, a retry after a dropped connection) must never re-upload the
  // video, duplicate the history entry, or move credits a second time.
  if (job.settled && job.resultJson) {
    try {
      const record = JSON.parse(job.resultJson) as GenerationRecord;
      return { status: "ready", record, parts: job.segments?.length ?? 1 };
    } catch {
      /* fall through and poll the provider again */
    }
  }

  const segments = job.segments ?? [{ operation: job.operation, model: "", seconds: job.seconds }];
  const results = await Promise.all(segments.map((s) => pollVideoOperation(s.operation)));
  const failure = results.find((r) => r.status === "failed");
  if (failure && failure.status === "failed") {
    if (!job.settled) {
      await settleVideoJob(uid, job.id);
      await refundCredits({
        uid,
        credits: job.credits,
        feature: `video-${job.kind}-${job.quality}`,
        reference: job.id,
        note: `Video ${job.kind} failed: ${failure.message}`.slice(0, 180),
      }).catch(() => {});
    }
    console.error(`[studio] video job ${job.id} failed: ${failure.message}`);
    return { status: "failed", message: failure.message };
  }
  const done = results.filter((r) => r.status === "ready").length;
  if (done < segments.length) {
    // Timeout: a provider that never finishes must not leave the user waiting
    // forever, and must not keep their credits either.
    const startedAt = job.createdAt ? Date.parse(job.createdAt) : Number.NaN;
    if (Number.isFinite(startedAt) && Date.now() - startedAt > VIDEO_JOB_TIMEOUT_MS) {
      if (!job.settled) {
        await settleVideoJob(uid, job.id);
        await refundCredits({
          uid,
          credits: job.credits,
          feature: `video-${job.kind}-${job.quality}`,
          reference: job.id,
          note: "Video generation timed out",
        }).catch(() => {});
      }
      return {
        status: "failed",
        message: "Video generation timed out. Your credits have been returned — please try again.",
      };
    }
    // Truthful status only: the phase and percentage come from the provider's
    // own reported figures. Nothing here ever claims progress the provider has
    // not reported, and it never reaches 100% before the video really exists.
    const pending = results.filter((r) => r.status === "pending");
    const reported = pending
      .map((r) => (r.status === "pending" ? r.progress : undefined))
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const phases = pending
      .map((r) => (r.status === "pending" ? r.phase : undefined))
      .filter((value): value is string => typeof value === "string" && value.length > 0);
    const providerProgress =
      reported.length > 0 ? Math.round(reported.reduce((a, b) => a + b, 0) / reported.length) : null;
    // Segment-level completion is a real fact; blend it with provider progress.
    const blended =
      ((done + (providerProgress ?? 0) / 100) / segments.length) * 100;
    const phase = phases[0] ?? "Generating";
    return {
      status: "pending",
      phase:
        segments.length > 1 ? `${phase} (${done}/${segments.length} scenes ready)` : phase,
      progress: Math.min(95, Math.max(1, Math.round(blended))),
    };
  }

  // Every shot is rendered — join them into ONE final video so the user
  // previews and downloads the complete requested length, not a single shot.
  const clips = results.flatMap((r) => (r.status === "ready" ? [r.bytes] : []));
  const { joinMp4 } = await import("@/lib/mp4-concat.server");
  const joined = joinMp4(clips);
  const finalBytes = joined?.bytes ?? clips[0];
  if (!finalBytes) return { status: "failed", message: "The finished video could not be saved." };
  const plannedSeconds = segments.reduce((n, s) => n + s.seconds, 0);
  const actualSeconds = joined?.seconds ?? plannedSeconds;
  const hasAudio = joined?.hasAudio ?? false;

  const fileName = `${slugify(job.title || "video")}-${job.quality}-${Math.round(actualSeconds)}s.mp4`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "video/mp4",
    bytes: finalBytes,
  });
  const record = await recordGeneration(uid, {
    kind: "video",
    title: job.title || "AI video",
    prompt: job.title,
    url,
    fileName,
    contentType: "video/mp4",
    sizeBytes: finalBytes.length,
    credits: job.credits,
    option: `${qualityLabel(job.quality)} · ${job.kind === "edit" ? "edited" : "generated"} · ${actualSeconds}s${
      job.creditRate ? ` · ${job.creditRate} credits/sec · ${job.credits} credits` : ""
    }${hasAudio ? " · with audio" : " · silent"}${
      segments.length > 1 ? ` · ${segments.length} shots joined` : ""
    }`,
  });
  await settleVideoJob(uid, job.id, record);
  const notice =
    job.wantsAudio && !hasAudio
      ? "This render came back without an audio track, so the video is silent — try again or add the spoken line in quotes."
      : !joined && clips.length > 1
        ? "The shots could not be joined automatically, so this is the opening shot of your sequence."
        : null;
  return {
    status: "ready",
    record,
    parts: segments.length,
    seconds: actualSeconds,
    hasAudio,
    notice,
  };
}

/* -------------------------------------------------------------------------- */
/* AI Music Studio                                                           */
/* -------------------------------------------------------------------------- */

export async function runMusicStudio(input: {
  idToken: string;
  prompt: string;
  mode: MusicMode;
  seconds: number;
  quality: QualityLevel;
  attachments?: StudioAttachment[];
}): Promise<GenerationRecord> {
  const uid = await requireUid(input.idToken);
  const { listGenerationRules } = await import("@/lib/token-pricing.server");
  const musicRule = (await listGenerationRules()).find((row) => row.operation === "music.render" && row.status === "active");
  if (!musicRule || !["second", "minute"].includes(musicRule.unit)) {
    throw new Error("Configure music.render as a per-second or per-minute rule in Admin Live Credit Pricing.");
  }
  const { featurePrice } = await import("@/lib/feature-pricing.server");
  const credits = await featurePrice("music_render", input.seconds);
  // Server-side abuse guard: music renders are expensive, so cap bursts per user.
  await enforceRateLimit("studio-music", uid, 12, 5 * 60_000);
  await spendCredits({
    uid,
    feature: `music-${input.quality}`,
    credits,
    note: `Music studio (${input.mode}) — Admin Live Credit Pricing ${musicRule.id}:v${musicRule.version}`,
    metadata: { pricingSource: "Admin Live Credit Pricing", pricingRuleId: musicRule.id, pricingRuleVersion: musicRule.version, seconds: input.seconds },
  });
  try {
    const source = await readAttachments(
      input.attachments,
      "Describe the musical style, mood, tempo and instruments suggested by these files.",
    );
    const { spec, bytes, detail } = await generateMusicBytes({
      prompt: source ? `${input.prompt}\n\nReference material:\n${source}` : input.prompt,
      seconds: input.seconds,
      mode: input.mode,
    });
    const fileName = `${slugify(spec.title || input.prompt)}.wav`;
    const { url } = await uploadGeneratedFile({ uid, fileName, contentType: "audio/wav", bytes });
    return recordGeneration(uid, {
      kind: "music",
      title: spec.title || input.prompt.slice(0, 90),
      prompt: input.prompt,
      url,
      fileName,
      contentType: "audio/wav",
      sizeBytes: bytes.length,
      credits,
      option:
        `${input.mode} · ${Math.round(spec.tempo || 96)} BPM · ${detail.seconds}s · ` +
        `${detail.vocals ? "vocal" : "instrumental"} · ${QUALITY_LABEL[input.quality]}`,
    });
  } catch (error) {
    await refundCredits({
      uid,
      credits,
      feature: `music-${input.quality}`,
      note: "Music generation failed — refunded automatically.",
    });
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* Live quality pricing (for client-side estimates only)                     */
/* -------------------------------------------------------------------------- */

export async function runQualityPricing() {
  const pricing = await getPricing();
  return pricing.quality;
}
