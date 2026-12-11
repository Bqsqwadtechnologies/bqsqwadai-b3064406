/** Server-side read/write of the admin-editable BQ-Codron price list. */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { mergeCodronPricing, marginOf, CODRON_PRICE_KEYS, type CodronPricingConfig } from "@/lib/codron-pricing";

const DOC = "config/codronPricing";
let cache: { at: number; value: CodronPricingConfig } | null = null;

export async function readCodronPricing(opts: { fresh?: boolean } = {}): Promise<CodronPricingConfig> {
  if (!opts.fresh && cache && Date.now() - cache.at < 60_000) return cache.value;
  let stored: unknown = null;
  try { stored = await adminGetDoc(DOC); } catch { stored = null; }
  const value = mergeCodronPricing(stored);
  cache = { at: Date.now(), value };
  return value;
}

/** Saves admin prices. Rejects any enabled price that would lose money (< 1x). */
export async function saveCodronPricing(next: CodronPricingConfig, actor: string): Promise<CodronPricingConfig> {
  const current = await readCodronPricing({ fresh: true });
  const merged = mergeCodronPricing({ ...next, version: current.version, updatedAt: current.updatedAt });
  for (const key of CODRON_PRICE_KEYS) {
    const it = merged.items[key];
    if (it.enabled && it.providerUsd > 0 && marginOf(it, merged.netUsdPerCredit) < 1) {
      throw new Error(`"${it.label}" would be charged below provider cost. Raise the credit price first.`);
    }
  }
  const items = Object.fromEntries(CODRON_PRICE_KEYS.map((key) => {
    const it = merged.items[key];
    return [key, { credits: it.credits, providerUsd: it.providerUsd, enabled: it.enabled }];
  }));
  const saved = {
    netUsdPerCredit: merged.netUsdPerCredit,
    items,
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  await adminSetDoc(DOC, saved as never, false);
  cache = null;
  return readCodronPricing({ fresh: true });
}
