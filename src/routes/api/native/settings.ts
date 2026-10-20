/**
 * Cross-platform preference sync for the native app.
 * Only an explicit allow-list is writable; identity, billing, entitlements and
 * administrator fields are never accepted from the client.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

const ALLOWED_KEYS = new Set([
  "theme", "language", "voice", "notificationsEnabled",
  "dailyReminderEnabled", "soundEnabled", "fontScale",
  "chatRetentionMinutes", "preferredModel", "defaultWorkspaceId",
  "theme_mode", "accent_palette", "training_consent", "chat_history",
  "auto_save", "memory_enabled", "web_search_enabled", "voice_replies",
  "camera_enhance", "companion_memory", "truthguard_sources",
  "notifications_enabled", "text_scale", "file_box_retention_days",
]);

function sanitizeSettings(value: unknown): Record<string, string | number | boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Settings must be an object.");
  }
  const out: Record<string, string | number | boolean> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (typeof raw === "boolean") out[key] = raw;
    else if (typeof raw === "number" && Number.isFinite(raw)) {
      if (key === "fontScale") out[key] = Math.min(1.5, Math.max(0.8, raw));
      else if (key === "text_scale") out[key] = Math.min(1.8, Math.max(0.85, raw));
      else if (key === "chatRetentionMinutes") out[key] = Math.min(1440, Math.max(0, Math.trunc(raw)));
      else if (key === "file_box_retention_days") out[key] = [7, 14, 30, 90].includes(Math.trunc(raw)) ? Math.trunc(raw) : 30;
    } else if (typeof raw === "string") {
      const max = key === "language" || key === "voice" ? 40 : key === "preferredModel" ? 100 : 200;
      out[key] = raw.trim().slice(0, max);
    }
  }
  return out;
}

export const Route = createFileRoute("/api/native/settings")({
  server: {
    handlers: {
      GET: async ({ request }) => withNativeUser(request, async (user) => {
        const { adminGetDoc } = await import("@/lib/firebase-admin.server");
        const profile = await adminGetDoc(`users/${user.uid}`);
        const settings = profile?.settings && typeof profile.settings === "object"
          ? profile.settings as Record<string, unknown> : {};
        const featureSettings = profile?.featureSettings && typeof profile.featureSettings === "object"
          ? profile.featureSettings as Record<string, unknown> : {};
        return Response.json({ settings, featureSettings });
      }),
      PATCH: async ({ request }) => withNativeUser(request, async (user) => {
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON body." }, { status: 400 }); }
        const raw = body && typeof body === "object" && "settings" in body
          ? (body as { settings: unknown }).settings : body;
        let patch: Record<string, string | number | boolean>;
        try { patch = sanitizeSettings(raw); } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : "Invalid settings." }, { status: 400 });
        }
        const { adminGetDoc, adminSetDoc } = await import("@/lib/firebase-admin.server");
        const profile = await adminGetDoc(`users/${user.uid}`);
        const oldSettings = profile?.settings && typeof profile.settings === "object"
          ? profile.settings as Record<string, unknown> : {};
        const merged = { ...oldSettings, ...patch };
        await adminSetDoc(`users/${user.uid}`, { settings: merged as never }, true);
        return Response.json({ ok: true, settings: merged });
      }),
    },
  },
});
