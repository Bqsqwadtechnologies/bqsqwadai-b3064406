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

  // Enforce upload limit based on credits (1 upload per 20 credits minimum, or use daily limits)
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  if ((input.attachments?.length ?? 0) > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

  const { planIncludesUsage, priceProviderTokens } = await import("@/lib/usage-billing.server");
  const feature = (await getPricing()).features.find((f) => f.id === tier.featureId);
  if (feature?.enabled === false) throw new Error("This feature is disabled.");
  await enforceRateLimit(`studio-${tier.featureId}`, uid, 20, 60_000);
  const included = await planIncludesUsage(uid, tier.featureId);
  const quote = await priceProviderTokens({ model: "gpt-image-1", provider: "openai", feature: tier.featureId, planId: balance.plan, inputTokens: Math.ceil(input.prompt.length / 4) + 200, outputTokens: 0, inputImageTokens: (input.attachments?.length ?? 0) * 20000, outputImageTokens: 20000 });
  const requestId = newId();
  let reserved = 0;
  let credits = 0;
  let bytes: Uint8Array;
  if (!included) {
    await spendCredits({ uid, feature: `${tier.featureId}.reserve`, credits: quote.credits, requestId, type: "usage", note: "Image usage reservation" });
    reserved = balance.plan === "admin" ? 0 : quote.credits;
  }
  try {
    const generated = await generateImageBytes(input.prompt, input.quality, input.attachments ?? []);
    bytes = generated.bytes;
    const measured = await priceProviderTokens({ model: "gpt-image-1", provider: "openai", feature: tier.featureId, planId: balance.plan, ...generated.usage });
    credits = included || balance.plan === "admin" ? 0 : measured.credits;
    if (credits > reserved) await spendCredits({ uid, feature: tier.featureId, credits: credits - reserved, requestId, type: "usage", note: "Image measured usage adjustment" });
    if (credits < reserved) await refundCredits({ uid, credits: reserved - credits, feature: tier.featureId, reference: requestId, note: "Unused image reservation returned" });
    reserved = 0;
    await recordProviderUsage({ uid, requestId, feature: tier.featureId, inputTokens: generated.usage.inputTokens + generated.usage.inputImageTokens, outputTokens: generated.usage.outputImageTokens, cachedInputTokens: 0, model: "gpt-image-1", provider: "openai", estimatedApiCostUsd: measured.providerCostUsd, creditsCharged: credits, creditsBefore: balance.total, creditsAfter: (await getBalance(uid)).total, freeRequest: included, adminBypass: balance.plan === "admin", status: "completed" });
  } catch (error) {
    if (reserved > 0) await refundCredits({ uid, credits: reserved, feature: tier.featureId, reference: requestId, note: "Image failed; reservation returned" });
    throw error;
  }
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
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  if ((input.attachments?.length ?? 0) > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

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
  const balance = await getBalance(uid);
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  if ((input.attachments?.length ?? 0) > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

  const credits = await chargeFeature({
    uid,
    featureId: "pdf",
    fallback: 0.5,
    note: `PDF generation (${input.template})`,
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
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  if ((input.attachments?.length ?? 0) > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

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
  const balance = await getBalance(uid);
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  if ((input.attachments?.length ?? 0) > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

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
    ["logo", 20],
    ["banner", 20],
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
/* -------------------------------------------------------------------------- */
/* Professional image editing                                                */
/* -------------------------------------------------------------------------- */

import {
  imageEditCost,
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
  const allowedUploads = Math.max(1, Math.floor(balance.total / 20));
  const attachmentsCount = 1 + (input.backgroundImage ? 1 : 0);
  if (attachmentsCount > allowedUploads) {
    throw new Error(`You can only upload ${allowedUploads} files with your current balance.`);
  }

  const pricing = await getPricing();
  const credits = imageEditCost(pricing.quality, input.quality);
  await spendCredits({
    uid,
    feature: `image-edit-${input.quality}`,
    credits,
    note: `Image edit: ${input.operation}`,
  });
  let bytes: Uint8Array;
  try {
    bytes = await editImageBytes({
      image: input.image,
      operation: input.operation,
      detail: input.detail,
      quality: input.quality,
      backgroundImage: input.backgroundImage,
    });
  } catch (error) {
    await refundCredits({
      uid,
      credits,
      feature: `image-edit-${input.quality}`,
      note: "Image edit failed — refunded automatically.",
    });
    throw error;
  }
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
    videoGenerationCost,
    videoQualityRate,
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
  const rate = videoQualityRate(quality, liveVideo.rates);
  const credits = videoGenerationCost(quality, seconds, liveVideo.rates);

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
    metadata: { jobId, quality, seconds, rate, credits },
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
    const adjusted = Math.min(credits, videoGenerationCost(quality, plannedSeconds));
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
  const pricing = await getPricing();
  const credits = timedCost(musicRate(pricing.quality, input.quality), input.seconds);
  // Server-side abuse guard: music renders are expensive, so cap bursts per user.
  await enforceRateLimit("studio-music", uid, 12, 5 * 60_000);
  await spendCredits({
    uid,
    feature: `music-${input.quality}`,
    credits,
    note: `Music studio (${input.mode})`,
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
