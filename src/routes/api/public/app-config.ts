import { createFileRoute } from "@tanstack/react-router";
import {
  readAppConfigCache,
  writeAppConfigCache,
  type AppConfigBody,
} from "@/lib/app-config-cache.server";

/**
 * Public app configuration, served entirely from this website backend.
 *
 * It reads the same records the legacy Worker used (`publicAppConfig/app` and
 * `config/authMedia`) plus the uploaded branding logo in `config/appConfig`, so
 * the Android app and the website get one answer without any Worker call.
 */
const WORKSPACE_IDS = [
  "CHAT", "VIDEO", "SEARCH", "TRUTH_GUARD", "FRONTIER_LAB", "CAMERA", "VOICE", "PERSONAL", "LIFE",
  "COMPANION", "LEARNING", "BUSINESS", "ORGANIZATION_STUDIO", "DATA_ANALYSIS", "AUDIO_TRANSLATOR", "ADMIN",
];

type Doc = Record<string, unknown> | null;

function absoluteUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const text = value.trim();
  if (text.startsWith("/")) return "https://bqsqwadai.com" + text;
  return text.startsWith("https://") ? text : null;
}

function trustedLogo(branding: Doc): string | null {
  // AdminBranding writes logoUrl. If that field exists, it is canonical:
  // a null value means the owner intentionally reset branding and must
  // not fall through to an older notificationLogoUrl. Only legacy docs
  // without logoUrl use the notificationLogoUrl compatibility field.
  const hasCanonicalLogo = Boolean(branding && Object.prototype.hasOwnProperty.call(branding, "logoUrl"));
  const candidate: unknown = hasCanonicalLogo ? branding?.logoUrl : branding?.notificationLogoUrl;
  if (typeof candidate !== "string" || !/^https:\/\//i.test(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    const allowedStorageHosts = ["firebasestorage.googleapis.com", "storage.googleapis.com"];
    if (
      allowedStorageHosts.includes(parsed.hostname) ||
      parsed.hostname === "bqsqwadai.com" ||
      parsed.hostname.endsWith(".bqsqwadai.com")
    ) {
      return parsed.href;
    }
  } catch {
    // Ignore malformed stored URLs.
  }
  return null;
}

export function buildAppConfig(app: Doc, media: Doc, branding: Doc): AppConfigBody {
  const d = app ?? {};
  const raw = d.dailyFeatureAnnouncement;
  const announcement = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const order = Array.isArray(d.workspaceOrder)
    ? (d.workspaceOrder as unknown[]).map(String).filter((id) => WORKSPACE_IDS.includes(id))
    : WORKSPACE_IDS;
  const enabled = d.workspaceEnabled && typeof d.workspaceEnabled === "object"
    ? (d.workspaceEnabled as Record<string, unknown>)
    : Object.fromEntries(WORKSPACE_IDS.map((id) => [id, true]));
  const theme = String(d.themeMode ?? "");
  return {
    chatBackgroundUrl: absoluteUrl(d.chatBackgroundUrl),
    logoUrl: trustedLogo(branding),
    authBackgroundVideoUrl: media ? absoluteUrl(media.videoUrl) : absoluteUrl(d.authBackgroundVideoUrl),
    authBackgroundVideoEnabled: media ? media.enabled === true : d.authBackgroundVideoEnabled === true,
    dailyFeatureAnnouncement: announcement
      ? {
          id: String(announcement.id ?? "").slice(0, 120),
          title: String(announcement.title ?? "").slice(0, 100),
          body: String(announcement.body ?? "").slice(0, 500),
          feature: String(announcement.feature ?? "").slice(0, 80),
          enabled: announcement.enabled === true,
        }
      : null,
    workspaceOrder: order,
    workspaceEnabled: enabled,
    themeMode: theme === "light" || theme === "dark" || theme === "system" ? theme : "system",
  };
}

export const Route = createFileRoute("/api/public/app-config")({
  server: {
    handlers: {
      GET: async () => {
        // Same answer for everyone: reuse it for 5 minutes instead of reading
        // the database on every page view.
        const hit = readAppConfigCache();
        if (hit) {
          return Response.json(hit, { headers: { "cache-control": "public, max-age=300" } });
        }
        let complete = true;
        let admin: typeof import("@/lib/firebase-admin.server") | null = null;
        try {
          admin = await import("@/lib/firebase-admin.server");
        } catch {
          complete = false;
        }
        const read = async (path: string): Promise<Doc> => {
          if (!admin) return null;
          try {
            return (await admin.adminGetDoc(path)) as Doc;
          } catch {
            complete = false;
            return null;
          }
        };
        const [app, media, branding] = await Promise.all([
          read("publicAppConfig/app"),
          read("config/authMedia"),
          read("config/appConfig"),
        ]);
        const body = buildAppConfig(app, media, branding);
        if (!complete) {
          // Keep public configuration available, but do not cache a partial answer.
          return Response.json(body, { headers: { "cache-control": "private, no-store" } });
        }
        writeAppConfigCache(body);
        return Response.json(body, { headers: { "cache-control": "public, max-age=300" } });
      },
    },
  },
});
