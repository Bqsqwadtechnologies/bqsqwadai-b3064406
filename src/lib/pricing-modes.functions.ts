/**
 * Pricing-mode multipliers: a public read for in-feature cost hints and an
 * administrator-only editor. Prices are always applied on the server.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const token = z.string().min(20);
const multiplier = z.number().min(1).max(100);
const modeMap = z.record(z.string().max(20), multiplier.nullable().optional());

async function requirePricingAdmin(idToken: string) {
  const guard = await import("./learning-guard.server");
  const access = await import("./admin-access.server");
  const ip = await guard.callerIp();
  return access.requirePermission(idToken, "pricing.manage", ip);
}

/** Effective multipliers for one consumer feature (public, no prices from the browser). */
export const getConsumerModePricing = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ feature: z.string().trim().min(2).max(40) }).parse(data),
  )
  .handler(async ({ data }) => {
    const modes = await import("./pricing-modes");
    const { readModeMultiplierConfig } = await import("./pricing-modes.server");
    const config = await readModeMultiplierConfig();
    const feature = modes.canonicalConsumerFeature(data.feature);
    const allowed = modes.CONSUMER_FEATURE_MODES[feature] ?? ["standard"];
    const multipliers = Object.fromEntries(
      allowed.map((mode) => [mode, modes.resolveModeMultiplier(config, feature, mode).multiplier]),
    ) as Record<string, number>;
    let searchCreditsPerSite: number | null = null;
    try {
      const { listGenerationRules } = await import("./token-pricing.server");
      const rule = (await listGenerationRules()).find(
        (r) =>
          r.operation === "web.search" && r.status === "active" && (!r.model || r.model === "*"),
      );
      searchCreditsPerSite = rule ? Number(rule.creditsPerUnit || 0) : null;
    } catch {
      searchCreditsPerSite = null;
    }
    return { feature, multipliers, searchCreditsPerSite };
  });

export const adminGetModeMultipliers = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: token }).parse(data))
  .handler(async ({ data }) => {
    await requirePricingAdmin(data.idToken);
    const modes = await import("./pricing-modes");
    const { readModeMultiplierConfig } = await import("./pricing-modes.server");
    const config = await readModeMultiplierConfig({ fresh: true });
    return {
      config: {
        defaults: config.defaults ?? {},
        features: config.features ?? {},
        version: Number(config.version || 0),
        updatedAt: String(config.updatedAt ?? ""),
      },
      featureModes: modes.CONSUMER_FEATURE_MODES,
      defaultMultiplier: modes.DEFAULT_ADVANCED_MODE_MULTIPLIER,
    };
  });

export const adminSaveModeMultipliers = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        defaults: modeMap,
        features: z.record(z.string().max(40), modeMap),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requirePricingAdmin(data.idToken);
    const clean = (map: Record<string, number | null | undefined>) =>
      Object.fromEntries(
        Object.entries(map).filter(([, value]) => typeof value === "number"),
      ) as Record<string, number>;
    const { saveModeMultiplierConfig } = await import("./pricing-modes.server");
    const features = Object.fromEntries(
      Object.entries(data.features).map(([feature, map]) => [feature, clean(map)]),
    );
    const saved = await saveModeMultiplierConfig(
      { defaults: clean(data.defaults), features } as never,
      String((admin as { uid?: string }).uid ?? "admin"),
    );
    return { ok: true as const, version: Number(saved.version || 0) };
  });
