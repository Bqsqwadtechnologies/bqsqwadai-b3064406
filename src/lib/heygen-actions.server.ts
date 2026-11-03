/**
 * BQ Sqwad AI — HeyGen video studio actions (server only).
 *
 * Money rules enforced here, never in the browser:
 *  1. Authenticate, rate-limit and de-duplicate the request.
 *  2. Price the render from the admin-managed rate table (client numbers ignored).
 *  3. Reserve the estimated credits BEFORE calling HeyGen.
 *  4. On completion, settle against the *actual* rendered duration:
 *     refund the difference when it is shorter, charge the difference when longer.
 *  5. On any failure, refund every reserved credit and record the failure.
 */
import { requireUid } from "@/lib/chat.server";
import { enforceRateLimit } from "@/lib/guard.server";
import { getBalance, newId, refundCredits, spendCredits } from "@/lib/credits.server";
import {
  recordGeneration,
  slugify,
  uploadGeneratedFile,
  type GenerationRecord,
} from "@/lib/studio.server";
import {
  DEFAULT_HEYGEN_RATES,
  HEYGEN_ASPECT_LABEL,
  HEYGEN_QUALITIES,
  HEYGEN_QUALITY_LABEL,
  HEYGEN_QUALITY_NOTE,
  HEYGEN_RESOLUTION,
  estimateScriptSeconds,
  heygenCreditCost,
  heygenProviderCostUsd,
  resolveHeygenQuality,
  type HeygenAspect,
  type HeygenQuality,
} from "@/lib/heygen-catalog";
import {
  downloadHeygenVideo,
  findHeygenType,
  getHeygenCatalog,
  getHeygenSettings,
  getHeygenStatus,
  heygenCallbackUrl,
  heygenConfigured,
  markHeygenJobSettled,
  readHeygenJob,
  recordHeygenCost,
  saveHeygenJob,
  startHeygenRender,
} from "@/lib/heygen.server";

const FEATURE = "heygen-video";

/** An avatar render that has not finished within this window is timed out. */
const HEYGEN_JOB_TIMEOUT_MS = 25 * 60_000;

/* -------------------------------------------------------------------------- */
/* Studio configuration for the browser                                       */
/* -------------------------------------------------------------------------- */

export async function runHeygenStudio(input: { idToken: string }) {
  const uid = await requireUid(input.idToken);
  const [settings, balance] = await Promise.all([getHeygenSettings(), getBalance(uid)]);
  const configured = heygenConfigured() && settings.enabled;
  const catalog = configured
    ? await getHeygenCatalog().catch(() => ({ avatars: [], voices: [] }))
    : { avatars: [], voices: [] };
  const { listGenerationRules } = await import("@/lib/token-pricing.server");
  const videoRule = (await listGenerationRules()).filter((row) => row.operation === "video.generate" && row.status === "active")
    .sort((a, b) => b.version - a.version)[0];
  const perSecond = videoRule && ["second", "minute"].includes(videoRule.unit)
    ? (videoRule.unit === "second" ? videoRule.creditsPerUnit : videoRule.creditsPerUnit / 60)
    : 0;
  const liveRates = Object.fromEntries(HEYGEN_QUALITIES.map((tier) => [tier, perSecond])) as Record<HeygenQuality, number>;

  return {
    configured,
    rates: liveRates,
    balance: balance.total,
    qualities: HEYGEN_QUALITIES.map((tier) => ({
      id: tier,
      label: HEYGEN_QUALITY_LABEL[tier],
      note: HEYGEN_QUALITY_NOTE[tier],
      creditPerSecond: perSecond,
      resolution: HEYGEN_RESOLUTION[tier],
    })),
    aspects: Object.entries(HEYGEN_ASPECT_LABEL).map(([id, label]) => ({ id, label })),
    types: settings.types
      .filter((t) => t.active)
      .map((t) => ({
        id: t.id,
        label: t.label,
        blurb: t.blurb,
        mode: t.mode,
        qualities: t.qualities,
        aspects: t.aspects,
        needsAvatar: t.needsAvatar,
        needsVoice: t.needsVoice,
        maxSeconds: t.maxSeconds,
        maxInput: t.maxInput,
        limitation: t.limitation,
      })),
    avatars: catalog.avatars,
    voices: catalog.voices,
  };
}

/* -------------------------------------------------------------------------- */
/* Start a render                                                             */
/* -------------------------------------------------------------------------- */

export async function runHeygenStart(input: {
  idToken: string;
  typeId: string;
  quality: HeygenQuality;
  aspect: HeygenAspect;
  text: string;
  avatarIds?: string[];
  voiceId?: string | null;
  seconds?: number;
  /** Multi-scene renders: one entry per scene, assembled into one video. */
  scenes?: Array<{ script: string; avatarId?: string | null; voiceId?: string | null }>;
  requestId?: string | null;
}): Promise<{
  jobId: string;
  estimatedCredits: number;
  estimatedSeconds: number;
  quality: HeygenQuality;
  notice: string | null;
}> {
  const uid = await requireUid(input.idToken);
  await enforceRateLimit("heygen-video", uid, 30, 60_000);

  const settings = await getHeygenSettings();
  if (!settings.enabled || !heygenConfigured()) {
    throw new Error("Avatar video generation is temporarily unavailable. Please try again later.");
  }
  const type = findHeygenType(settings, input.typeId);
  if (!type || !type.active) {
    throw new Error("That video type is not available. Please pick one of the listed options.");
  }
  if (type.entitlement) {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    const { requireEntitlement } = await import("@/lib/entitlements.server");
    const user = await verifyIdToken(input.idToken);
    await requireEntitlement(user, type.entitlement as never, "studio/heygen-video");
  }

  const text = input.text.trim();
  if (text.length < 3) throw new Error("Please write what the video should say or show.");
  if (text.length > type.maxInput) {
    throw new Error(`Keep this under ${type.maxInput} characters for ${type.label}.`);
  }
  const avatarIds = (input.avatarIds ?? []).filter((id) => typeof id === "string" && id.length > 5);
  if (type.needsAvatar && avatarIds.length === 0) {
    throw new Error("Choose an avatar for this video.");
  }
  const scenes = (input.scenes ?? [])
    .map((scene) => ({
      script: String(scene.script ?? "").trim(),
      avatarId: scene.avatarId ?? null,
      voiceId: scene.voiceId ?? null,
    }))
    .filter((scene) => scene.script.length > 1)
    .slice(0, 8);
  if (type.mode === "scenes" && scenes.length === 0) {
    throw new Error("Add at least one scene with a script.");
  }

  // Duplicate-submit guard: a double tap can never start two paid renders.
  if (input.requestId) {
    const { claimOnce } = await import("@/lib/guard.server");
    const claimed = await claimOnce(`heygen-video:${uid}`, input.requestId, 300_000);
    if (!claimed) {
      throw new Error("That video is already being generated. Please wait for it to finish.");
    }
  }

  // Effective quality: never promise a tier the provider cannot deliver, and
  // never charge for one either — the delivered tier sets the rate.
  const resolved = resolveHeygenQuality(type, input.quality);
  const { listGenerationRules } = await import("@/lib/token-pricing.server");
  const videoRule = (await listGenerationRules()).find((row) => row.operation === "video.generate" && row.status === "active");
  if (!videoRule || !["second", "minute"].includes(videoRule.unit)) {
    throw new Error("Configure video.generate as a per-second or per-minute rule in Admin Live Credit Pricing.");
  }
  const rate = videoRule.unit === "second" ? videoRule.creditsPerUnit : videoRule.creditsPerUnit / 60;
  const aspect: HeygenAspect = type.aspects.includes(input.aspect) ? input.aspect : type.aspects[0]!;

  // A requested duration is honoured by writing enough spoken script for it, so
  // the estimate is the longer of "what was written" and "what was asked for".
  const requested = Number.isFinite(Number(input.seconds))
    ? Math.max(0, Math.round(Number(input.seconds)))
    : 0;
  const scriptSeconds =
    type.mode === "scenes"
      ? scenes.reduce((sum, scene) => sum + estimateScriptSeconds(scene.script), 0)
      : estimateScriptSeconds(text);
  const estimatedSeconds =
    type.mode === "script" || type.mode === "scenes"
      ? Math.min(type.maxSeconds, Math.max(3, scriptSeconds, requested))
      : Math.min(type.maxSeconds, Math.max(4, requested || 10));
  const baseCredits = Math.max(0, Number(videoRule.credits || 0));
  const estimatedCredits = Number((baseCredits + rate * estimatedSeconds).toFixed(7));

  const balance = await getBalance(uid);
  if (balance.total < estimatedCredits) {
    throw new Error(
      `You need about ${estimatedCredits} credits for this ${HEYGEN_QUALITY_LABEL[resolved.quality]} video and you have ${balance.total}. Top up to continue.`,
    );
  }

  const jobId = newId();
  const title = text.slice(0, 120);

  // Reserve first: a provider failure refunds in full, so a render can never
  // happen without a charge, nor a charge without a render.
  const before = balance.total;
  const after = await spendCredits({
    uid,
    feature: `${FEATURE}-${resolved.quality}`,
    credits: estimatedCredits,
    note: `${type.label} (${HEYGEN_QUALITY_LABEL[resolved.quality]}, ~${estimatedSeconds}s) — job ${jobId}`,
    metadata: { jobId, typeId: type.id, aspect },
  });
  const charged = Math.max(0, before - after.total);

  let ref: string;
  try {
    ref = await startHeygenRender({
      type,
      resolution: resolved.resolution,
      aspect,
      text,
      avatarIds,
      voiceId: input.voiceId?.trim() || null,
      seconds: estimatedSeconds,
      idempotencyKey: `${uid}-${jobId}`,
      title,
      ...(scenes.length > 0 ? { scenes } : {}),
      callbackUrl: await heygenCallbackUrl(uid, jobId),
    });
  } catch (error) {
    if (charged > 0) {
      await refundCredits({
        uid,
        credits: charged,
        feature: `${FEATURE}-${resolved.quality}`,
        reference: jobId,
        note: "Avatar video could not start",
      }).catch(() => {});
    }
    await recordHeygenCost({
      id: jobId,
      uid,
      typeId: type.id,
      quality: resolved.quality,
      seconds: 0,
      credits: 0,
      providerUsd: null,
      status: "failed",
    });
    throw error;
  }

  await saveHeygenJob(uid, {
    id: jobId,
    ref,
    typeId: type.id,
    typeLabel: type.label,
    quality: resolved.quality,
    aspect,
    reserved: estimatedCredits,
    charged,
    rate,
    baseCredits,
    estimatedSeconds,
    title,
    createdAt: new Date().toISOString(),
    settled: false,
  });

  const notice = resolved.downgraded
    ? `${HEYGEN_QUALITY_LABEL[input.quality]} is not available for ${type.label}; rendering in ${HEYGEN_QUALITY_LABEL[resolved.quality]} and billing at that rate.`
    : type.limitation;

  return {
    jobId,
    estimatedCredits,
    estimatedSeconds,
    quality: resolved.quality,
    notice,
  };
}

/* -------------------------------------------------------------------------- */
/* Poll a render                                                              */
/* -------------------------------------------------------------------------- */

export async function runHeygenCheck(input: {
  idToken: string;
  jobId: string;
}): Promise<
  | { status: "pending"; phase: string; progress: number }
  | { status: "failed"; message: string }
  | { status: "ready"; record: GenerationRecord; credits: number; seconds: number }
> {
  const uid = await requireUid(input.idToken);
  return settleHeygenJob(uid, input.jobId);
}

/**
 * Poll-or-settle for one job. Callable from the authenticated poll and from the
 * provider completion webhook, so a finished render is stored exactly once.
 */
export async function settleHeygenJob(
  uid: string,
  jobId: string,
): Promise<
  | { status: "pending"; phase: string; progress: number }
  | { status: "failed"; message: string }
  | { status: "ready"; record: GenerationRecord; credits: number; seconds: number }
> {
  const job = await readHeygenJob(uid, jobId);
  if (!job) return { status: "failed", message: "That video job could not be found." };

  // Already finished: replay the stored outcome instead of downloading,
  // re-uploading and re-recording the same video on every extra poll.
  if (job.settled && job.resultJson) {
    try {
      const record = JSON.parse(job.resultJson) as GenerationRecord;
      return { status: "ready", record, credits: job.charged, seconds: job.estimatedSeconds };
    } catch {
      /* fall through and poll the provider again */
    }
  }

  let state;
  try {
    state = await getHeygenStatus(job.ref);
  } catch (error) {
    console.error(`[heygen] status check failed for ${job.id}`, error);
    return {
      status: "pending",
      phase: "Rendering",
      progress: 45,
    };
  }

  if (state.status === "pending") {
    const startedAt = job.createdAt ? Date.parse(job.createdAt) : Number.NaN;
    if (Number.isFinite(startedAt) && Date.now() - startedAt > HEYGEN_JOB_TIMEOUT_MS) {
      if (!job.settled) {
        await markHeygenJobSettled(uid, job.id);
        if (job.charged > 0) {
          await refundCredits({
            uid,
            credits: job.charged,
            feature: `${FEATURE}-${job.quality}`,
            reference: job.id,
            note: "Avatar video timed out",
          }).catch(() => {});
        }
        await recordHeygenCost({
          id: job.id,
          uid,
          typeId: job.typeId,
          quality: job.quality,
          seconds: 0,
          credits: 0,
          providerUsd: null,
          status: "failed",
        });
      }
      return {
        status: "failed",
        message:
          "This video took too long to render. Your credits have been returned — please try again.",
      };
    }
    return { status: "pending", phase: state.phase, progress: state.progress };
  }

  if (state.status === "failed") {
    if (!job.settled) {
      await markHeygenJobSettled(uid, job.id);
      if (job.charged > 0) {
        await refundCredits({
          uid,
          credits: job.charged,
          feature: `${FEATURE}-${job.quality}`,
          reference: job.id,
          note: `Avatar video failed: ${state.message}`.slice(0, 180),
        }).catch(() => {});
      }
      await recordHeygenCost({
        id: job.id,
        uid,
        typeId: job.typeId,
        quality: job.quality,
        seconds: 0,
        credits: 0,
        providerUsd: null,
        status: "failed",
      });
    }
    console.error(`[heygen] job ${job.id} failed: ${state.message}`);
    return { status: "failed", message: state.message };
  }

  // Ready — bill the real duration, then store the MP4 in the user's library.
  const seconds = Math.max(1, Math.round(state.seconds));
  const finalCredits = Number((Math.max(0, Number(job.baseCredits || 0)) + heygenCreditCost(job.rate, seconds)).toFixed(7));
  let credits = job.charged;

  // Download and verify the file BEFORE settling credits: an unplayable file is
  // a failed job, so the user keeps every credit.
  const bytes = await downloadHeygenVideo(state.url);
  const { verifyMp4 } = await import("@/lib/video-verify.server");
  const check = verifyMp4(bytes);
  if (!check.ok) {
    if (!job.settled) {
      await markHeygenJobSettled(uid, job.id);
      if (job.charged > 0) {
        await refundCredits({
          uid,
          credits: job.charged,
          feature: `${FEATURE}-${job.quality}`,
          reference: job.id,
          note: `Avatar video unplayable: ${check.reason}`.slice(0, 180),
        }).catch(() => {});
      }
      await recordHeygenCost({
        id: job.id,
        uid,
        typeId: job.typeId,
        quality: job.quality,
        seconds: 0,
        credits: 0,
        providerUsd: null,
        status: "failed",
      });
    }
    console.error(`[heygen] job ${job.id} unplayable: ${check.reason}`);
    const { recordIncident } = await import("@/lib/monitoring.server");
    await recordIncident({
      source: "video",
      severity: "warning",
      message: `Avatar video finished but ${check.reason}`,
      context: { jobId: job.id, quality: job.quality },
      uid,
    }).catch(() => undefined);
    return {
      status: "failed",
      message: `The render finished but ${check.reason}. Your credits have been returned — please try again.`,
    };
  }

  if (!job.settled) {
    await markHeygenJobSettled(uid, job.id);
    const difference = finalCredits - job.reserved;
    if (job.charged > 0 && difference < 0) {
      await refundCredits({
        uid,
        credits: Math.abs(difference),
        feature: `${FEATURE}-${job.quality}`,
        reference: job.id,
        note: `Avatar video ran ${seconds}s — unused reservation returned`,
      }).catch(() => {});
      credits = Math.max(0, job.charged - Math.abs(difference));
    } else if (job.charged > 0 && difference > 0) {
      const extra = await spendCredits({
        uid,
        feature: `${FEATURE}-${job.quality}`,
        credits: difference,
        note: `Avatar video ran ${seconds}s — settling the extra time`,
        metadata: { jobId: job.id },
      }).catch(() => null);
      if (extra) credits = job.charged + difference;
    }
    const settings = await getHeygenSettings();
    const type = findHeygenType(settings, job.typeId);
    await recordHeygenCost({
      id: job.id,
      uid,
      typeId: job.typeId,
      quality: job.quality,
      seconds,
      credits: job.charged > 0 ? credits : 0,
      providerUsd: type ? heygenProviderCostUsd(type, job.quality, seconds) : null,
      status: "completed",
    });
  }

  const fileName = `${slugify(job.title || "avatar-video")}-${job.quality}.mp4`;
  const { url } = await uploadGeneratedFile({
    uid,
    fileName,
    contentType: "video/mp4",
    bytes,
  });
  const record = await recordGeneration(uid, {
    kind: "video",
    title: job.title || job.typeLabel,
    prompt: job.title,
    url,
    fileName,
    contentType: "video/mp4",
    sizeBytes: bytes.length,
    credits,
    option: `${job.typeLabel} · ${HEYGEN_QUALITY_LABEL[job.quality]} · ${job.aspect} · ${seconds}s`,
  });

  // Store the finished record so any later poll short-circuits above.
  await markHeygenJobSettled(uid, job.id, record);

  return { status: "ready", record, credits, seconds };
}

/* -------------------------------------------------------------------------- */
/* Admin console                                                              */
/* -------------------------------------------------------------------------- */

export async function runHeygenAdminState() {
  const { listHeygenCosts } = await import("@/lib/heygen.server");
  const [settings, costs] = await Promise.all([getHeygenSettings(true), listHeygenCosts(150)]);
  const completed = costs.filter((c) => c.status === "completed");
  const creditsBilled = completed.reduce((sum, c) => sum + c.credits, 0);
  const providerUsd = completed.reduce((sum, c) => sum + (c.providerUsd ?? 0), 0);
  const secondsRendered = completed.reduce((sum, c) => sum + c.seconds, 0);
  return {
    configured: heygenConfigured(),
    settings,
    costs: costs.slice(0, 60),
    totals: {
      renders: completed.length,
      failed: costs.length - completed.length,
      creditsBilled,
      secondsRendered,
      providerUsd: Number(providerUsd.toFixed(2)),
      unknownCostRenders: completed.filter((c) => c.providerUsd === null).length,
    },
  };
}
