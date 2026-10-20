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
        const [profile, featureSettings] = await Promise.all([
          adminGetDoc(`users/${user.uid}`),
          adminGetDoc(`featureSettings/${user.uid}`),
        ]);
        const profileSettings = profile?.settings && typeof profile.settings === "object"
          ? profile.settings as Record<string, unknown> : {};
        const featureValues = featureSettings?.settings && typeof featureSettings.settings === "object"
          ? featureSettings.settings as Record<string, unknown> : featureSettings ?? {};
        return Response.json({ settings: { ...profileSettings, ...featureValues } });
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
        const [profile, featureSettings] = await Promise.all([
          adminGetDoc(`users/${user.uid}`),
          adminGetDoc(`featureSettings/${user.uid}`),
        ]);
        const oldProfile = profile?.settings && typeof profile.settings === "object"
          ? profile.settings as Record<string, unknown> : {};
        const oldFeature = featureSettings?.settings && typeof featureSettings.settings === "object"
          ? featureSettings.settings as Record<string, unknown> : featureSettings ?? {};
        const merged = { ...oldProfile, ...oldFeature, ...patch };
        await Promise.all([
          adminSetDoc(`users/${user.uid}`, { settings: merged as never }, true),
          adminSetDoc(`featureSettings/${user.uid}`, { uid: user.uid, settings: merged as never, updatedAt: new Date().toISOString() as never }, true),
        ]);
        return Response.json({ ok: true, settings: merged });
      }),
    },
  },
});
