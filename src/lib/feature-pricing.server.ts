import { adminGetDoc, adminSetDoc, adminListDocs } from "@/lib/firebase-admin.server";

const FEATURE_OPERATION_ALIASES: Record<string, string> = {\n  deep_research: "web.research",
  pdf: "file.pdf",
  image_generation: "image.generate",
  image_edit: "image.edit",
  chat_background_upload: "chat.background_upload",
  team_member_message: "team.member_message",
  video_generation: "video.generate",
  file_pdf: "file.pdf",
  file_generation_docx: "file.docx",
  file_generation_xlsx: "file.xlsx",
  file_generation_csv: "file.csv",
  file_generation_txt: "file.txt",
  file_generation_md: "file.md",
  file_generation_html: "file.html",
  file_generation_json: "file.json",
  file_generation_code: "file.code",
  file_generation_xml: "file.xml",
  file_generation_yaml: "file.yaml",
  music: "music.generate",
  music_render: "music.render",
  resume: "resume.generate",
};

const operationForFeature = (feature: string) =>
  FEATURE_OPERATION_ALIASES[feature] || `feature.${feature}`;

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
export async function featurePrice(name: string, units = 0, modelId?: string, imageEditQuality?: string): Promise<number> {
  await seedAdminPricingDefaults();
  const feature = String(name || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 100);
  if (!feature) throw new Error("price_not_configured");
  if (feature === "deep_research") {
    const { chargeForGeneration } = await import("@/lib/token-pricing.server");
    return (await chargeForGeneration("web.research")).credits;
  }
  // The Admin Live Credit Pricing generation rule is the primary source.
  // Mirror its fixed credit price into the legacy capability document so the
  // Cloudflare Worker and older Android handlers observe the same live value.
  const editTier = imageEditQuality === "standard" ? "low" : imageEditQuality === "hd" ? "medium" : imageEditQuality === "2k" || imageEditQuality === "4k" ? "high" : "medium";
  const operation = feature === "image_edit" && imageEditQuality
    ? `image.generate.${editTier}.square`
    : operationForFeature(feature);
  const generationRules = feature === "image_edit" && imageEditQuality\n    ? await (await import("@/lib/token-pricing.server")).listGenerationRules()\n    : await adminListDocs("generationCostRules").catch(() => []);
  const generationRule = generationRules
    .filter((row) =>
      String(row.operation || "") === operation &&
      String(row.status || "inactive") === "active" &&
      (modelId ? String(row.model || "") === modelId : (!row.model || String(row.model) === "*")) &&
      (!row.effectiveFrom || new Date(row.effectiveFrom).getTime() <= Date.now()),
    )
    .sort((a, b) => Number(b.version || 0) - Number(a.version || 0))[0];
  if (generationRule) {
    const unit = String(generationRule.unit || "none");
    const count = Number(units);
    if (unit !== "none" && (!Number.isFinite(count) || count <= 0)) {
      throw new Error("pricing_units_required");
    }
    const normalizedUnits = unit === "minute" && (operation === "video.generate" || operation === "music.render") ? count / 60 : count;
    const generationCredits = Number(generationRule.credits) + Number(generationRule.creditsPerUnit || 0) * (unit === "none" ? 0 : normalizedUnits);
    if (Number.isFinite(generationCredits) && generationCredits >= 0) {
      if (unit === "none" && !modelId) {
        await adminSetDoc(`adminAdvancedOptions/capability_${feature}`, {
          name: feature,
          creditCost: generationCredits,
          pricingRuleId: String(generationRule.id || ""),
          pricingRuleVersion: Number(generationRule.version || 1),
          updatedAt: new Date().toISOString(),
        });
      }
      return generationCredits;
    }
  }
  if (modelId) {
    await adminSetDoc(`adminAlerts/missingModelPrice_${feature}_${modelId.replace(/[^a-z0-9_-]/gi, "_")}`, {
      type: "missing_model_generation_price", feature, modelId,
      message: "No active model-specific generation price is configured for this model and feature.",
      detectedAt: new Date().toISOString(), status: "open",
    }).catch(() => {});
    throw new Error("model_price_not_configured");
  }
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
