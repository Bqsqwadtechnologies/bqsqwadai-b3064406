/**
 * Published versions of a BQ-Codron site, kept on the site record so the
 * owner can put an earlier version back live in one tap ("rollback"). Pure
 * helpers shared by the server, the website and (mirrored) the Android app.
 * Every published version stays in storage, so a rollback costs nothing and
 * uploads nothing: it only changes which version is served.
 */

export const SITE_HISTORY_MAX = 20;

export type SiteVersion = {
  version: number;
  publishedAt: string;
  files: number;
  bytes: number;
};

/** Any stored value becomes a clean list, newest first, without duplicates. */
export function normalizeHistory(raw: unknown): SiteVersion[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: SiteVersion[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const version = Math.trunc(Number(o.version));
    if (!Number.isFinite(version) || version < 1 || seen.has(version)) continue;
    seen.add(version);
    out.push({
      version,
      publishedAt: typeof o.publishedAt === "string" ? o.publishedAt : "",
      files: Math.max(0, Math.trunc(Number(o.files) || 0)),
      bytes: Math.max(0, Math.trunc(Number(o.bytes) || 0)),
    });
  }
  return out.sort((a, b) => b.version - a.version).slice(0, SITE_HISTORY_MAX);
}

/** Adds a newly published version to the list (keeps the newest SITE_HISTORY_MAX). */
export function recordVersion(history: unknown, entry: SiteVersion): SiteVersion[] {
  return normalizeHistory([
    entry,
    ...normalizeHistory(history).filter((v) => v.version !== entry.version),
  ]);
}

/** The version visitors see: the rolled-back one when set, otherwise the newest. */
export function liveVersionOf(row: { version?: unknown; liveVersion?: unknown } | null): number {
  if (!row) return 0;
  const latest = Math.trunc(Number(row.version) || 0);
  const live = Math.trunc(Number(row.liveVersion) || 0);
  return live >= 1 && live <= latest ? live : latest;
}

/** Plain-language reason a rollback can't happen, or null when it can. */
export function rollbackProblem(
  history: SiteVersion[],
  live: number,
  target: number,
): string | null {
  if (!Number.isInteger(target) || target < 1) return "Choose a version to put live.";
  if (target === live) return "That version is already live.";
  if (!history.some((v) => v.version === target)) return "That version is no longer available.";
  return null;
}
