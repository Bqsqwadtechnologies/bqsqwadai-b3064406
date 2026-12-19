/** Short-lived per-instance cache of the public app config (same answer for everyone). */
export type AppConfigBody = { chatBackgroundUrl: string | null; logoUrl: string | null };

let cached: { body: AppConfigBody; until: number } | null = null;

export function readAppConfigCache(): AppConfigBody | null {
  return cached && cached.until > Date.now() ? cached.body : null;
}

export function writeAppConfigCache(body: AppConfigBody, ttlMs = 5 * 60_000): void {
  cached = { body, until: Date.now() + ttlMs };
}

export function clearAppConfigCache(): void {
  cached = null;
}
