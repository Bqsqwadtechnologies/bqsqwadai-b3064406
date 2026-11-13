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

const THEME_MODES = new Set(["light", "system", "dark", "amoled", "midnight", "ocean", "aurora", "sunset"]);
const ACCENT_PALETTES = new Set(["signature", "blue", "indigo", "violet", "teal", "emerald", "rose", "amber", "graphite"]);
const THEME_ACCENTS_LIGHT: Record<string, string> = {
  signature: "#1565C0", blue: "#1565C0", indigo: "#3949AB", violet: "#6A1B9A",
  teal: "#00695C", emerald: "#2E7D32", rose: "#1565C0", amber: "#8A4B00", graphite: "#455A64",
};
const THEME_ACCENTS_DARK: Record<string, string> = {
  signature: "#5BA9FF", blue: "#64B5F6", indigo: "#9FA8DA", violet: "#CE93D8",
  teal: "#80CBC4", emerald: "#A5D6A7", rose: "#5BA9FF", amber: "#FFD180", graphite: "#B0BEC5",
};
const THEME_BACKGROUNDS: Record<string, string> = {
  light: "#F7F9FC", system: "#F7F9FC", dark: "#070A10", amoled: "#000000",
  midnight: "#040711", ocean: "#031216", aurora: "#090713", sunset: "#0E1016",
};
const THEME_SURFACES: Record<string, string> = {
  light: "#FFFFFF", system: "#FFFFFF", dark: "#0D1119", amoled: "#000000",
  midnight: "#080D1B", ocean: "#071C21", aurora: "#120D1E", sunset: "#151A24",
};
function inferAccent(theme: Record<string, unknown> | undefined): string {
  const primary = String(theme?.primary || "").toLowerCase();
  const pairs: Array<[string, string]> = [
    ["#2196f3", "blue"], ["#3b82f6", "blue"], ["#1565c0", "blue"], ["#64b5f6", "blue"],
    ["#5c6bc0", "indigo"], ["#3949ab", "indigo"], ["#9fa8da", "indigo"],
    ["#7e57c2", "violet"], ["#ce93d8", "violet"], ["#a855f7", "violet"], ["#6a1b9a", "violet"],
    ["#26a69a", "teal"], ["#00695c", "teal"], ["#80cbc4", "teal"],
    ["#43a047", "emerald"], ["#22c55e", "emerald"], ["#a5d6a7", "emerald"], ["#2e7d32", "emerald"],
    ["#ffa000", "amber"], ["#ffd180", "amber"], ["#8a4b00", "amber"],
    ["#78909c", "graphite"], ["#b0bec5", "graphite"], ["#455a64", "graphite"], ["#5ba9ff", "signature"],
  ];
  return pairs.find(([hex]) => primary === hex)?.[1] ?? "signature";
}
function isDarkThemeColor(value: string): boolean {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return false;
  const n = Number.parseInt(match[1], 16);
  const luminance = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return luminance < 0.5;
}
function normalizeThemeMode(theme: Record<string, unknown> | undefined): string | undefined {
  const id = String(theme?.id || "").toLowerCase();
  if (THEME_MODES.has(id)) return id;
  if (id === "blue" || id === "green") return "ocean";
  if (id === "purple") return "aurora";
  if (id === "custom") {
    const bg = String(theme?.background || "").toLowerCase();
    return bg === "#000000" ? "amoled" : isDarkThemeColor(bg) ? "dark" : "light";
  }
  return undefined;
}

const ALLOWED_KEYS = new Set([
  "theme", "language", "voice", "voiceId", "voiceLanguage", "voiceStyle", "voiceSpeed", "voiceCaptions", "voiceFastMode", "voiceFloating", "voiceBackground", "notificationsEnabled",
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
    } else if (["voiceId", "voiceLanguage", "voiceStyle", "voiceSpeed"].includes(key)) {
      if (typeof raw !== "string") continue;
      const candidate = raw.trim().slice(0, 64);
      if (key === "voiceStyle" && !["concise", "balanced", "detailed", "friendly", "professional"].includes(candidate)) continue;
      if (key === "voiceSpeed" && !["slow", "normal", "fast"].includes(candidate)) continue;
      if (key === "voiceLanguage" && !/^(auto|[a-z]{2,3}(-[A-Z]{2})?)$/.test(candidate)) continue;
      if (key === "voiceId" && !/^[a-z0-9_-]{1,64}$/.test(candidate)) continue;
      out[key] = candidate;
    } else if (key === "theme_mode") {
      if (typeof raw === "string" && THEME_MODES.has(raw.trim().toLowerCase())) out[key] = raw.trim().toLowerCase();
    } else if (key === "accent_palette") {
      if (typeof raw === "string" && ACCENT_PALETTES.has(raw.trim().toLowerCase())) out[key] = raw.trim().toLowerCase();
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
        const canonicalTheme = profile?.theme && typeof profile.theme === "object"
          ? profile.theme as Record<string, unknown> : undefined;
        const canonicalThemeMode = normalizeThemeMode(canonicalTheme);
        if (canonicalThemeMode) settings.theme_mode = canonicalThemeMode;
        if (canonicalTheme) settings.accent_palette = inferAccent(canonicalTheme);
        // Voice preferences are stored on the canonical user profile by the website.
        // Project them into the native settings payload so Android sees the same values.
        for (const key of ["voiceId", "voiceLanguage", "voiceStyle", "voiceSpeed", "voiceCaptions", "voiceFastMode", "voiceFloating", "voiceBackground"]) {
          if (Object.prototype.hasOwnProperty.call(profile ?? {}, key)) settings[key] = (profile as Record<string, unknown>)[key];
        }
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
        const existingTheme = profile?.theme && typeof profile.theme === "object"
          ? profile.theme as Record<string, unknown> : {};
        const themeMode = typeof patch.theme_mode === "string" ? patch.theme_mode : normalizeThemeMode(existingTheme) || "light";
        const accentPalette = typeof patch.accent_palette === "string" ? patch.accent_palette : inferAccent(existingTheme);
        const themeChanged =
          (typeof patch.theme_mode === "string" && patch.theme_mode !== normalizeThemeMode(existingTheme)) ||
          (typeof patch.accent_palette === "string" && patch.accent_palette !== inferAccent(existingTheme));
        const syncedTheme = themeChanged ? {
          ...existingTheme,
          id: themeMode,
          background: THEME_BACKGROUNDS[themeMode],
          secondary: THEME_SURFACES[themeMode],
          bubble: THEME_SURFACES[themeMode],
          aiBubble: THEME_SURFACES[themeMode],
          primary: (themeMode === "light" || themeMode === "system" ? THEME_ACCENTS_LIGHT : THEME_ACCENTS_DARK)[accentPalette],
          button: (themeMode === "light" || themeMode === "system" ? THEME_ACCENTS_LIGHT : THEME_ACCENTS_DARK)[accentPalette],
          userBubble: (themeMode === "light" || themeMode === "system" ? THEME_ACCENTS_LIGHT : THEME_ACCENTS_DARK)[accentPalette],
        } : undefined;
        const voiceProfilePatch: Record<string, unknown> = {};
        for (const key of ["voiceId", "voiceLanguage", "voiceStyle", "voiceSpeed", "voiceCaptions", "voiceFastMode", "voiceFloating", "voiceBackground"]) {
          if (Object.prototype.hasOwnProperty.call(patch, key)) voiceProfilePatch[key] = patch[key];
        }
        await adminSetDoc(`users/${user.uid}`, {
          settings: merged as never,
          ...voiceProfilePatch,
          featureSettings: mergedFeatureSettings as never,
          ...(syncedTheme ? { theme: syncedTheme as never } : {}),
          ...(personalInformation !== undefined ? { personalInformation } : {}),
          updatedAt: new Date().toISOString(),
        }, true);
        return Response.json({ ok: true, settings: merged, featureSettings: mergedFeatureSettings });
      }),
    },
  },
});
