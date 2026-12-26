/**
 * A29 Trash: deleted BQ-Codron workspaces stay restorable for 30 days.
 * Shared rules (website + `core/CodronTrash.kt` on Android).
 */
export const TRASH_DAYS = 30;
const DAY = 86_400_000;

export function trashExpiresAt(trashedAt: string): number {
  const t = Date.parse(trashedAt);
  return Number.isFinite(t) ? t + TRASH_DAYS * DAY : 0;
}

/** Whole days left before the workspace is removed for good (0 = goes today). */
export function trashDaysLeft(trashedAt: string, now: number): number {
  const end = trashExpiresAt(trashedAt);
  if (!end) return 0;
  return Math.max(0, Math.floor((end - now) / DAY));
}

export function isTrashExpired(trashedAt: string, now: number): boolean {
  const end = trashExpiresAt(trashedAt);
  return !!end && now >= end;
}

export function trashLabel(trashedAt: string, now: number): string {
  if (isTrashExpired(trashedAt, now)) return "Being removed";
  const d = trashDaysLeft(trashedAt, now);
  if (d < 1) return "Removed for good today";
  return d === 1 ? "1 day left" : `${d} days left`;
}
