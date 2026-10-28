import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

/**
 * Shared fixed-output price lookup. The Worker and both clients use the same
 * adminAdvancedOptions/capability_<feature> document; missing prices fail closed.
 */
export async function featurePrice(name: string): Promise<number> {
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
