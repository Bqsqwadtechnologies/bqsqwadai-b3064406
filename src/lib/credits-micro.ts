/**
 * Credit amounts as integer micro-units (7 decimal places).
 * Never use JS floats for settlement math.
 *
 * Formula (aligned with app token-billing + billing-test-vectors intent):
 *   credits = ((uncachedInput * rIn + cached * rCached + output * rOut) / 1_000_000) * modelMultiplier
 * All rates and the multiplier are themselves scaled micro-units where applicable.
 */

export const SCALE = 10_000_000n; // 7 decimals

export function parseCredits(input: string): bigint {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(trimmed)) {
    throw new Error("invalid_credit_amount");
  }
  const [whole, frac = ""] = trimmed.split(".");
  return BigInt(whole) * SCALE + BigInt(frac.padEnd(7, "0"));
}

export function formatCredits(u: bigint): string {
  const w = u / SCALE;
  const f = (u % SCALE).toString().padStart(7, "0");
  // Trim trailing zeros for display, keep at least one fractional digit if non-zero whole? keep full 7 for audit.
  return `${w}.${f}`;
}

export function formatCreditsShort(u: bigint): string {
  const s = formatCredits(u);
  return s.replace(/\.?0+$/, "") || "0";
}

/** Rates are credits per 1M tokens, stored as micro-units (bigint). Multiplier is scaled by SCALE (1.0 = SCALE). */
export function creditsFor(
  t: { input: bigint; cached: bigint; output: bigint },
  r: { inPer1M: bigint; cachedPer1M: bigint; outPer1M: bigint },
  mult: bigint /* scaled by SCALE */,
): bigint {
  const uncached = t.input > t.cached ? t.input - t.cached : 0n;
  const raw =
    (uncached * r.inPer1M + t.cached * r.cachedPer1M + t.output * r.outPer1M) / 1_000_000n;
  return (raw * mult) / SCALE;
}

/** Convert a decimal number of credits (e.g. from admin form) to micro-units safely. */
export function numberToMicro(n: number): bigint {
  if (!Number.isFinite(n) || n < 0) throw new Error("invalid_credit_amount");
  // Avoid float error: go through string with up to 7 decimals.
  const s = n.toFixed(7);
  return parseCredits(s);
}

export function microToNumber(u: bigint): number {
  // For UI display only — never for settlement.
  return Number(u) / Number(SCALE);
}
