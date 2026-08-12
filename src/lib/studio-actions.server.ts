/**
 * Server-only implementations behind the AI Studio server functions:
 * authenticate, charge credits, generate, store the file, record history.
 */
import { requireUid } from "@/lib/chat.server";
import { getBalance, newId } from "@/lib/credits.server";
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
  startVideoOperation,
  startVeoJob,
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
    title: input.prompt,
    quality: input.quality,
    credits,
    seconds: 8,
    kind: "generate",
  });
  return { jobId, credits };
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
  const result = await pollVideoOperation(job.operation);
  if (result.status !== "ready") return result;
  // A "ready" operation can still hand back an unplayable file; verify before
  // storing it or keeping the user's credits.
  const { verifyMp4 } = await import("@/lib/video-verify.server");
  const check = verifyMp4(result.bytes);
  if (!check.ok) {
    const { refundCredits } = await import("@/lib/credits.server");
    await refundCredits({
      uid,
      credits: job.credits,
      feature: `video-${job.quality}`,
      reference: job.id,
      note: `Video unplayable: ${check.reason}`.slice(0, 180),
    }).catch(() => {});
    const { recordIncident } = await import("@/lib/monitoring.server");
    await recordIncident({
      source: "video",
      severity: "warning",
      message: `Video generation finished but ${check.reason}`,
      context: { jobId: job.id, quality: job.quality },
      uid,
    }).catch(() => undefined);
    return {
      status: "failed",
      message: `The render finished but ${check.reason}. Your credits have been returned — please try again.`,
    };
  }
  const fileName = `${slugify(job.title)}-${job.quality}.mp4`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "video/mp4",
    bytes: result.bytes,
  });
  const record = await recordGeneration(uid, {
    kind: "video",
    title: job.title.slice(0, 90),
    prompt: job.title,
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
/* -------------------------------------------------------------------------- */
/* Professional image editing                                                */
/* -------------------------------------------------------------------------- */

import { getPricing, refundCredits, spendCredits } from "@/lib/credits.server";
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
  startVeoOperation,
  veoResolution,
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
  // trusted — the charge is always recalculated here.
  const quality = normaliseVideoQualityTier(input.quality);
  const seconds = assertSelectableVideoDuration(input.seconds);
  const rate = videoQualityRate(quality);
  const credits = videoGenerationCost(quality, seconds);

  const balance = await getBalance(uid);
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

/* -------------------------------------------------------------------------- */
/* Video editing (honest pipeline: reference-frame regeneration via Veo)     */
/* -------------------------------------------------------------------------- */

export async function runVideoEditStart(input: {
  idToken: string;
  operation: EditVideoOperation;
  detail: string;
  quality: QualityLevel;
  seconds: number;
  frame: StudioAttachment;
  backgroundFrame?: StudioAttachment;
}): Promise<{ jobId: string; credits: number }> {
  const uid = await requireUid(input.idToken);
  const pricing = await getPricing();
  const credits = timedCost(videoEditRate(pricing.quality, input.quality), input.seconds);
  const balance = await getBalance(uid);
  if (balance.total < credits) {
    throw new Error(`You need ${credits} credits for this edit. Top up to continue.`);
  }
  const instruction = videoEditInstruction(input.operation, input.detail);
  const reference = input.backgroundFrame ?? input.frame;
  const jobId = newId();
  // Reserve before calling the engine, and refund in full if it cannot start,
  // so an edit can never render unbilled or bill without rendering.
  await spendCredits({
    uid,
    feature: `video-edit-${input.quality}`,
    credits,
    note: `Video edit: ${input.operation}`,
  });
  let segments;
  try {
    segments = await startVeoJob({
      prompt: instruction,
      resolution: veoResolution(input.quality),
      seconds: input.seconds,
      reference,
      uid,
      quality: input.quality,
    });
  } catch (error) {
    await refundCredits({
      uid,
      credits,
      feature: `video-edit-${input.quality}`,
      reference: jobId,
      note: "Video edit could not start",
    }).catch(() => {});
    throw error;
  }
  await saveVideoJob(uid, {
    id: jobId,
    operation: segments[0]!.operation,
    title: `${input.operation.replace(/-/g, " ")}${input.detail ? `: ${input.detail}` : ""}`.slice(
      0,
      120,
    ),
    quality: input.quality,
    credits,
    seconds: input.seconds,
    kind: "edit",
    segments,
  });
  return { jobId, credits };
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
    return {
      status: "pending",
      phase:
        done === 0 ? "Generating scenes" : `Generating scenes (${done}/${segments.length} done)`,
      progress: Math.round((done / segments.length) * 80) + 10,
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
