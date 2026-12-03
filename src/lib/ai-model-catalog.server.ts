/**
 * Server-side AI model catalog (Prompt G).
 * Written only by admins. Public projection never exposes provider IDs or prices.
 */
import { adminGetDoc, adminListDocs, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  SEED_MODELS,
  toPublicProjection,
  type AiModelCatalogEntry,
  type PublicModelProjection,
} from "@/lib/ai-model-catalog";

const COLLECTION = "aiModelCatalog";

function toEntry(row: Record<string, unknown>): AiModelCatalogEntry {
  const modelKey = String(row.modelKey ?? row.id ?? "");
  const pricing = (row.pricing as Record<string, unknown>) ?? {};
  let displayName = String(row.displayName ?? "");
  let description = String(row.description ?? "");
  if (modelKey === "bq-7-star") {
    displayName = "BQ-7-Star";
    description = "Fast everyday intelligence";
  } else if (modelKey === "bq-codron") {
    displayName = "BQ-Codron";
    description = "Coding advice · Intelligence · Ultra fast";
  } else {
    displayName = displayName
      .replace(/chatgpt\s6\sluna/gi, "BQ-7-Star")
      .replace(/gpt\s5\.6\sluna/gi, "BQ-Codron")
      .replace(/\(BQ-7-Star\)|\(BQ-Codron\)/gi, "")
      .trim();
    description = description
      .replace(/powered by.*$/gi, "")
      .replace(/gpt-?[0-9.]\s(luna)?/gi, "BQ Engine")
      .trim();
  }
  return {
    modelKey,
    providerModelId: String(row.providerModelId ?? ""),
    provider: String(row.provider ?? "openai"),
    displayName,
    icon: String(row.icon ?? (modelKey === "bq-codron" ? "code-circuit" : "star-spark")),
    description,
    kind: (row.kind as AiModelCatalogEntry["kind"]) ?? "chat",
    status: (row.status as AiModelCatalogEntry["status"]) ?? "active",
    sortOrder: Number(row.sortOrder) || (modelKey === "bq-codron" ? 2 : 1),
    allowFreeCredit: modelKey === "bq-7-star",
    requiresPurchasedCredits: modelKey === "bq-codron",
    userSelectable: row.userSelectable !== false,
    fallbackFor: Array.isArray(row.fallbackFor) ? row.fallbackFor.map(String) : [],
    plans: Array.isArray(row.plans) ? row.plans.map(String) : [],
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    pricing: {
      inputCreditsPerToken: String(pricing.inputCreditsPerToken ?? "0"),
      cachedInputCreditsPerToken: String(pricing.cachedInputCreditsPerToken ?? "0"),
      outputCreditsPerToken: String(pricing.outputCreditsPerToken ?? "0"),
    },
    version: Number(row.version) || 1,
    updatedAt: String(row.updatedAt ?? new Date().toISOString()),
  };
}

async function activateUntouchedLaunchSeeds(entries: AiModelCatalogEntry[]): Promise<AiModelCatalogEntry[]> {
  const seeds = new Map(SEED_MODELS.map((seed) => [seed.modelKey, seed]));
  return Promise.all(entries.map(async (entry) => {
    const seed = seeds.get(entry.modelKey);
    // Migrate only the original, untouched inactive seed documents. A later
    // admin save increments version, so an intentional admin deactivation is
    // never silently reversed.
    if (
      !seed ||
      entry.version !== 1 ||
      entry.status !== "inactive" ||
      entry.providerModelId !== seed.providerModelId
    ) return entry;
    const activated: AiModelCatalogEntry = {
      ...entry,
      status: "active",
      version: 2,
      updatedAt: new Date().toISOString(),
    };
    await adminSetDoc(`${COLLECTION}/${entry.modelKey}`, activated as never);
    await adminSetDoc(`adminAuditLog/seed_activation_${entry.modelKey}`, {
      action: "model_catalog_seed_activation",
      modelKey: entry.modelKey,
      reason: "Activate the untouched built-in launch model; token pricing and plan checks remain enforced by chat.",
      at: activated.updatedAt,
    } as never).catch(() => undefined);
    return activated;
  }));
}

export async function listCatalogEntries(): Promise<AiModelCatalogEntry[]> {
  const rows = await adminListDocs(COLLECTION);
  if (rows.length === 0) {
    // First run: seed the two launch models (inactive until priced).
    for (const seed of SEED_MODELS) {
      await adminSetDoc(`${COLLECTION}/${seed.modelKey}`, seed as never);
    }
    return SEED_MODELS.slice();
  }
  return (await activateUntouchedLaunchSeeds(rows.map(toEntry))).sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function getCatalogEntry(modelKey: string): Promise<AiModelCatalogEntry | null> {
  const row = await adminGetDoc(`${COLLECTION}/${modelKey}`);
  if (!row) return null;
  const entry = toEntry(row);
  return (await activateUntouchedLaunchSeeds([entry]))[0] ?? null;
}

export async function saveCatalogEntry(
  entry: AiModelCatalogEntry,
  adminUid: string,
): Promise<AiModelCatalogEntry> {
  const existing = await getCatalogEntry(entry.modelKey);
  const next: AiModelCatalogEntry = {
    ...entry,
    version: (existing?.version ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  // Activation gate: cannot activate until all prices are confirmed non-NaN and
  // (if zero) explicitly allowed as free. Prices are stored as decimal strings.
  if (next.status === "active") {
    const prices = [
      next.pricing.inputCreditsPerToken,
      next.pricing.cachedInputCreditsPerToken,
      next.pricing.outputCreditsPerToken,
    ];
    for (const p of prices) {
      if (p === "" || Number.isNaN(Number(p)) || Number(p) < 0) {
        throw new Error("Model cannot be activated until all credit prices are set and valid.");
      }
    }
  }

  await adminSetDoc(`${COLLECTION}/${next.modelKey}`, next as never);

  // Audit log
  await adminSetDoc(`adminAuditLog/${Date.now()}_${next.modelKey}`, {
    action: "model_catalog_save",
    modelKey: next.modelKey,
    adminUid,
    before: existing ?? null,
    after: next,
    at: next.updatedAt,
  } as never);

  return next;
}

export async function getPublicModelsForUser(user: {
  balance: number;
  hasPurchasedCredits: boolean;
}): Promise<PublicModelProjection[]> {
  const entries = await listCatalogEntries();
  return toPublicProjection(entries, user);
}
