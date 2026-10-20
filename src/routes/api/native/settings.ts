/**
 * Cross-platform preference sync for the native app.
 * Only an explicit allow-list is writable; identity, billing, entitlements and
 * administrator fields are never accepted from the client.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

const FEATURE_KEY_MAP: Record<string, string> = {
  web_search_enabled: "web_search",
  chat_history: "history",
  auto_save: "save_files",
  voice_replies: "voice_responses",
  camera_enhance: "camera_enhance",
  companion_memory: "companion_memory",
  truthguard_sources: "truthguard_sources",
  notifications_enabled: "notifications",
  text_scale: "text_scale",
};

const ALLOWED_KEYS = new Set([
  "theme", "language", "voice", "notificationsEnabled",
  "dailyReminderEnabled", "soundEnabled", "fontScale",
  "chatRetentionMinutes", "preferredModel", "defaultWorkspaceId",
  "theme_mode", "accent_palette", "chat_history",
  "auto_save", "web_search_enabled", "voice_replies",
  "camera_enhance", "companion_memory", "truthguard_sources",
  "notifications_enabled", "text_scale", "personalInformation",
]);

function sanitizeSettings(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Settings must be an object.");
  }
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (key === "personalInformation") {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const source = raw as Record<string, unknown>;
      const bounded = (name: string, max: number) =>
        typeof source[name] === "string" ? String(source[name]).trim().slice(0, max) : "";
      const responseStyle = String(source.responseStyle || "Balanced");
      out.personalInformation = {
        aboutMe: bounded("aboutMe", 2000),
        interests: bounded("interests", 1200),
        goals: bounded("goals", 1200),
        preferences: bounded("preferences", 1200),
        instructions: bounded("instructions", 1200),
        responseStyle: ["Balanced", "Friendly", "Concise", "Professional", "Creative", "Tutor"].includes(responseStyle) ? responseStyle : "Balanced",
      };
    } else if (typeof raw === "boolean") out[key] = raw;
    else if (typeof raw === "number" && Number.isFinite(raw)) {
      if (key === "fontScale") out[key] = Math.min(1.5, Math.max(0.8, raw));
      else if (key === "text_scale") out[key] = Math.min(1.8, Math.max(0.85, raw));
      else if (key === "chatRetentionMinutes") out[key] = Math.min(1440, Math.max(0, Math.trunc(raw)));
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
          ? { ...(profile.settings as Record<string, unknown>) } : {};
        if (profile?.personalInformation && typeof profile.personalInformation === "object" && !Array.isArray(profile.personalInformation)) {
          settings.personalInformation = profile.personalInformation;
        }
        const featureSettings = profile?.featureSettings && typeof profile.featureSettings === "object"
          ? profile.featureSettings as Record<string, unknown> : {};
        // Project the canonical feature settings back to the stable native key
        // names so website edits win on the next Android settings refresh.
        for (const [nativeKey, canonicalKey] of Object.entries(FEATURE_KEY_MAP)) {
          if (Object.prototype.hasOwnProperty.call(featureSettings, canonicalKey)) {
            settings[nativeKey] = featureSettings[canonicalKey];
          }
        }
        return Response.json({ settings, featureSettings });
      }),
      PATCH: async ({ request }) => withNativeUser(request, async (user) => {
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON body." }, { status: 400 }); }
        const raw = body && typeof body === "object" && "settings" in body
          ? (body as { settings: unknown }).settings : body;
        let patch: Record<string, unknown>;
        try { patch = sanitizeSettings(raw); } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : "Invalid settings." }, { status: 400 });
        }
        const { adminGetDoc, adminSetDoc } = await import("@/lib/firebase-admin.server");
        const profile = await adminGetDoc(`users/${user.uid}`);
        const personalInformation = patch.personalInformation;
        delete patch.personalInformation;
        const oldSettings = profile?.settings && typeof profile.settings === "object"
          ? profile.settings as Record<string, unknown> : {};
        const oldFeatureSettings = profile?.featureSettings && typeof profile.featureSettings === "object"
          ? profile.featureSettings as Record<string, unknown> : {};
        const merged = { ...oldSettings, ...patch };
        const featurePatch: Record<string, string | number | boolean> = {};
        for (const [nativeKey, canonicalKey] of Object.entries(FEATURE_KEY_MAP)) {
          const value = patch[nativeKey];
          if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
            featurePatch[canonicalKey] = value;
          }
        }
        const mergedFeatureSettings = { ...oldFeatureSettings, ...featurePatch };
        await adminSetDoc(`users/${user.uid}`, {
          settings: merged as never,
          featureSettings: mergedFeatureSettings as never,
          ...(personalInformation !== undefined ? { personalInformation } : {}),
          updatedAt: new Date().toISOString(),
        }, true);
        return Response.json({ ok: true, settings: merged, featureSettings: mergedFeatureSettings });
      }),
    },
  },
});
