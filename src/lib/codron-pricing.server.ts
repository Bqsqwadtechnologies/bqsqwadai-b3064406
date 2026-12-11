/** Server-side read/write of the admin-editable BQ-Codron price list. */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  mergeCodronPricing,
  CODRON_PRICE_KEYS,
  CODRON_PRICING_SCHEME,
  type CodronPricingConfig,
} from "@/lib/codron-pricing";

const DOC = "config/codronPricing";
let cache: { at: number; value: CodronPricingConfig } | null = null;

export async function readCodronPricing(
  opts: { fresh?: boolean } = {},
): Promise<CodronPricingConfig> {
  if (!opts.fresh && cache && Date.now() - cache.at < 60_000) return cache.value;
  let stored: unknown = null;
  try {
    stored = await adminGetDoc(DOC);
  } catch {
    stored = null;
  }
  const value = mergeCodronPricing(stored);
  cache = { at: Date.now(), value };
  return value;
}

/** Saves exact admin prices (credits per unit, charged exactly as entered). */
export async function saveCodronPricing(
  next: CodronPricingConfig,
  actor: string,
): Promise<CodronPricingConfig> {
  const current = await readCodronPricing({ fresh: true });
  const merged = mergeCodronPricing({
    ...next,
    scheme: CODRON_PRICING_SCHEME,
    version: current.version,
    updatedAt: current.updatedAt,
  });
  const items = Object.fromEntries(
    CODRON_PRICE_KEYS.map((key) => {
      const it = merged.items[key];
      return [key, { credits: it.credits, enabled: it.enabled }];
    }),
  );
  const saved = {
    scheme: CODRON_PRICING_SCHEME,
    items,
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  await adminSetDoc(DOC, saved as never, false);
  cache = null;
  return readCodronPricing({ fresh: true });
}
