/**
 * Video provider registry — server-only.
 *
 * One place decides which engine renders a clip (Veo or Kling), so the studio
 * pipeline, pricing and credit handling stay exactly as they are. Admin config
 * lives in Firestore at `config/videoProvider`.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

export type VideoProvider = "veo" | "kling";
export type ProviderPreference = "auto" | VideoProvider;

export type VideoProviderConfig = {
  /** Which engine to try first. `auto` prefers Kling when enabled, else Veo. */
  preference: ProviderPreference;
  klingEnabled: boolean;
  klingModel: string;
  /** Fall back to the other engine when the preferred one cannot start. */
  fallback: boolean;
  /**
   * Presenter-first mode: every video prompt is rendered by a presenter avatar,
   * even when the request carries no script (the assistant writes one) and even
   * when it is just a photo (the photo becomes the presenter).
   */
  presenterForced: boolean;
};

export const DEFAULT_VIDEO_PROVIDER_CONFIG: VideoProviderConfig = {
  preference: "veo",
  // Retired from the active pipeline — HeyGen (avatar/agent video) and the
  // Veo/Kyma path handle every live render now.
  klingEnabled: false,
  klingModel: "kling-v2-1",
  fallback: true,
  presenterForced: false,
};

let cache: { value: VideoProviderConfig; at: number } | null = null;
const TTL = 5000;

export async function getVideoProviderConfig(force = false): Promise<VideoProviderConfig> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache.value;
  let value = DEFAULT_VIDEO_PROVIDER_CONFIG;
  try {
    const doc = await adminGetDoc("config/videoProvider");
    if (doc) {
      value = {
        preference:
          doc.preference === "veo" || doc.preference === "kling" ? doc.preference : "auto",
        // Ignore any legacy stored value: this engine is retired.
        klingEnabled: false,
        klingModel: String(doc.klingModel ?? DEFAULT_VIDEO_PROVIDER_CONFIG.klingModel),
        fallback: doc.fallback !== false,
        presenterForced: doc.presenterForced !== false,
      };
    }
  } catch {
    /* fall back to defaults — never block a render on config reads */
  }
  cache = { value, at: Date.now() };
  return value;
}

export async function saveVideoProviderConfig(
  patch: Partial<VideoProviderConfig>,
): Promise<VideoProviderConfig> {
  const current = await getVideoProviderConfig(true);
  const next: VideoProviderConfig = {
    preference: patch.preference ?? current.preference,
    klingEnabled: false,
    klingModel: (patch.klingModel ?? current.klingModel).trim() || "kling-v2-1",
    fallback: patch.fallback ?? current.fallback,
    presenterForced: patch.presenterForced ?? current.presenterForced,
  };
  await adminSetDoc("config/videoProvider", { ...next, updatedAt: new Date().toISOString() });
  cache = { value: next, at: Date.now() };
  return next;
}

/** Ordered list of engines to attempt for a new job. */
export async function providerOrder(): Promise<VideoProvider[]> {
  // Only the Veo/Kyma path is active; the retired engine is never started,
  // though existing in-flight jobs can still be polled.
  await getVideoProviderConfig();
  return ["veo"];
}
