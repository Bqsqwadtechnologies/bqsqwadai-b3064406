import {
  PRICING_MODE_CONFIG_PATH,
  resolveModeMultiplier,
  sanitizeModeMultiplierConfig,
  type ModeMultiplierConfig,
} from "@/lib/pricing-modes";

let cache: { at: number; config: ModeMultiplierConfig } | null = null;
const CACHE_MS = 30_000;

/** Administrator multiplier document shared with the Worker (30-second cache). */
export async function readModeMultiplierConfig(
  options: { fresh?: boolean } = {},
): Promise<ModeMultiplierConfig> {
  if (!options.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.config;
  const { adminGetDoc } = await import("@/lib/firebase-admin.server");
  const doc = (await adminGetDoc(PRICING_MODE_CONFIG_PATH).catch(
    () => null,
  )) as ModeMultiplierConfig | null;
  const config = doc ?? {};
  cache = { at: Date.now(), config };
  return config;
}

export async function modeMultiplierFor(feature: string, mode: string | undefined) {
  if (!mode || mode === "standard") return resolveModeMultiplier(null, feature, "standard");
  return resolveModeMultiplier(await readModeMultiplierConfig(), feature, mode);
}

export async function saveModeMultiplierConfig(input: ModeMultiplierConfig, adminUid: string) {
  const previous = await readModeMultiplierConfig({ fresh: true });
  const next = sanitizeModeMultiplierConfig(input, previous);
  const { adminSetDoc } = await import("@/lib/firebase-admin.server");
  const updatedAt = new Date().toISOString();
  // Full replace so cleared feature overrides really fall back to the default.
  await adminSetDoc(
    PRICING_MODE_CONFIG_PATH,
    { ...next, updatedAt, updatedBy: adminUid } as any,
    false,
  );
  const historyId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  await adminSetDoc(`pricingModeMultiplierHistory/${historyId}`, {
    ...next,
    previousVersion: Number(previous?.version || 0),
    updatedBy: adminUid,
    createdAt: updatedAt,
  } as any).catch(() => undefined);
  cache = { at: Date.now(), config: { ...next, updatedAt, updatedBy: adminUid } };
  return cache.config;
}
