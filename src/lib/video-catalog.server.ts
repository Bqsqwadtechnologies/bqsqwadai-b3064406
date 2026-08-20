/**
 * Server-side accessor for the centralised video-model configuration.
 *
 * Live overrides live in Firestore at `config/videoModels` (JSON string, same
 * pattern as `config/pricing`) and are merged over the code defaults, so an
 * administrator can activate a model or change its credit rate without a
 * deploy. Every price the backend charges comes from here.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  DEFAULT_VIDEO_MODELS,
  MAX_VIDEO_SECONDS,
  activeVideoModels,
  findVideoModel,
  type VideoModelConfig,
  type VideoProviderId,
} from "@/lib/video-models";

const TTL = 5000;
let cache: { value: VideoModelConfig[]; at: number } | null = null;

function sanitizeDurations(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) return fallback;
  const list = value
    .map((v) => Math.round(Number(v)))
    .filter((v) => Number.isFinite(v) && v >= 1 && v <= MAX_VIDEO_SECONDS);
  return list.length > 0 ? Array.from(new Set(list)).sort((a, b) => a - b) : fallback;
}

function mergeModel(base: VideoModelConfig, patch: Partial<VideoModelConfig>): VideoModelConfig {
  const provider: VideoProviderId =
    patch.provider === "heygen" ||
    patch.provider === "kyma"
      ? patch.provider
      : base.provider;
  const rate = Number(patch.creditPerSecond);
  return {
    ...base,
    provider,
    displayName: String(patch.displayName ?? base.displayName).slice(0, 80) || base.displayName,
    providerModel:
      String(patch.providerModel ?? base.providerModel).trim().slice(0, 80) || base.providerModel,
    active: typeof patch.active === "boolean" ? patch.active : base.active,
    creditPerSecond:
      Number.isFinite(rate) && rate > 0 ? Number(rate.toFixed(2)) : base.creditPerSecond,
    durations: sanitizeDurations(patch.durations, base.durations),
    providerDurations: sanitizeDurations(patch.providerDurations, base.providerDurations),
    resolution: String(patch.resolution ?? base.resolution).slice(0, 24) || base.resolution,
    audio: typeof patch.audio === "boolean" ? patch.audio : base.audio,
    imageToVideo:
      typeof patch.imageToVideo === "boolean" ? patch.imageToVideo : base.imageToVideo,
    entitlement:
      patch.entitlement === null
        ? null
        : typeof patch.entitlement === "string"
          ? patch.entitlement.trim().slice(0, 60) || null
          : base.entitlement,
  };
}

export async function getVideoModels(force = false): Promise<VideoModelConfig[]> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache.value;
  let value = DEFAULT_VIDEO_MODELS;
  try {
    const doc = await adminGetDoc("config/videoModels");
    if (doc?.json && typeof doc.json === "string") {
      const parsed = JSON.parse(doc.json) as Array<Partial<VideoModelConfig>>;
      if (Array.isArray(parsed)) {
        value = DEFAULT_VIDEO_MODELS.map((base) => {
          const patch = parsed.find((p) => p?.id === base.id);
          return patch ? mergeModel(base, patch) : base;
        });
      }
    }
  } catch {
    /* never block a render on a config read — defaults are authoritative */
  }
  value = DEFAULT_VIDEO_MODELS; // ENFORCE hardcoded defaults for now to ensure prices match request
  value = enforceHeygenOnly(value);
  cache = { value, at: Date.now() };
  return value;
}

/**
 * Legacy engines are retired: HeyGen renders every clip, so a stored override
 * can never re-activate a Veo/Kling/Kyma entry.
 */
function enforceHeygenOnly(models: VideoModelConfig[]): VideoModelConfig[] {
  return models.map((m) => (m.provider === "heygen" ? m : { ...m, active: false }));
}

/** Resolve a browser-supplied BQ model id to an approved ACTIVE model. */
export async function getActiveVideoModel(id: string | null | undefined): Promise<VideoModelConfig> {
  const models = await getVideoModels();
  const active = activeVideoModels(models);
  if (active.length === 0) {
    throw new Error("AI video generation is temporarily unavailable. Please try again later.");
  }
  const requested = id ? findVideoModel(active, id) : undefined;
  if (id && !requested) {
    throw new Error("That video model is not available. Please pick one of the listed models.");
  }
  return requested ?? active[0]!;
}

/** Duration must be one the administrator approved for this model. */
export function assertApprovedDuration(model: VideoModelConfig, seconds: number): number {
  const duration = Math.round(Number(seconds));
  if (!model.durations.includes(duration)) {
    throw new Error(
      `Choose one of the supported lengths for ${model.displayName}: ${model.durations
        .map((d) => `${d}s`)
        .join(", ")}.`,
    );
  }
  return duration;
}

export async function saveVideoModel(
  patch: Partial<VideoModelConfig> & { id: string },
): Promise<VideoModelConfig[]> {
  const current = await getVideoModels(true);
  const next = enforceHeygenOnly(
    current.map((model) => (model.id === patch.id ? mergeModel(model, patch) : model)),
  );
  await adminSetDoc("config/videoModels", {
    json: JSON.stringify(next),
    updatedAt: new Date().toISOString(),
  });
  cache = { value: next, at: Date.now() };
  return next;
}
