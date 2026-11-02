import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

const ADMIN_SEED_DEFAULTS = {
  image_generation: 1.5,
  image_edit: 1.5,
  chat_background_upload: 2,
  team_member_message: 0,
} as const;

let seedPromise: Promise<void> | null = null;

export async function seedAdminPricingDefaults(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      for (const [name, price] of Object.entries(ADMIN_SEED_DEFAULTS)) {
        const path = `adminAdvancedOptions/capability_${name}`;
        if (!(await adminGetDoc(path).catch(() => null))) {
          await adminSetDoc(path, { name, creditCost: price, seeded: true, updatedAt: new Date().toISOString() });
        }
      }
    })().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  await seedPromise;
}

/**
 * Shared fixed-output price lookup. The Worker and both clients use the same
 * adminAdvancedOptions/capability_<feature> document; missing prices fail closed.
 */
export async function featurePrice(name: string): Promise<number> {
  await seedAdminPricingDefaults();
  const feature = String(name || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 100);
  if (!feature) throw new Error("price_not_configured");
  const doc = await adminGetDoc(`adminAdvancedOptions/capability_${feature}`).catch(() => null);
  const value = Number(doc?.creditCost);
  if (doc?.creditCost !== undefined && doc?.creditCost !== null && Number.isFinite(value) && value >= 0) {
    return value;
  }
  await adminSetDoc(`adminAlerts/missingPrice_${feature}`, {
    type: "missing_feature_price",
    feature,
    message: "No admin credit price is configured for this feature.",
    detectedAt: new Date().toISOString(),
    status: "open",
  }).catch(() => {});
  throw new Error("price_not_configured");
}
