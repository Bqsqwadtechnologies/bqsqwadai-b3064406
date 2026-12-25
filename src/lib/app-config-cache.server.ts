/** Short-lived per-instance cache of the public app config (same answer for everyone). */
export type DailyFeatureAnnouncement = {
  id: string;
  title: string;
  body: string;
  feature: string;
  enabled: boolean;
};

export type AppConfigBody = {
  chatBackgroundUrl: string | null;
  logoUrl: string | null;
  authBackgroundVideoUrl?: string | null;
  authBackgroundVideoEnabled?: boolean;
  dailyFeatureAnnouncement?: DailyFeatureAnnouncement | null;
  workspaceOrder?: string[];
  workspaceEnabled?: Record<string, unknown>;
  themeMode?: "system" | "light" | "dark";
};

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
