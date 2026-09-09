/**
 * Chat attachment hygiene (client-safe, used on BOTH sides).
 *
 * One malformed attachment in a stored conversation used to crash the whole
 * chat request: `convertToModelMessages` throws on a file part with an empty,
 * relative or otherwise unusable URL, so the user got no reply at all and the
 * conversation stayed permanently broken.
 *
 * Everything here is defensive: valid attachments are preserved untouched,
 * unusable ones are dropped (and replaced by a short, honest text note so the
 * model still knows a file was once there). Attachment URLs coming from the
 * browser are never trusted.
 */

const SUPPORTED_PREFIXES = ["image/", "audio/", "video/", "text/"];
const SUPPORTED_EXACT = new Set([
  "application/pdf",
  "application/json",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",
]);

/** Supported media types only — anything else becomes a safe note. */
export function isSupportedMediaType(mediaType: unknown): boolean {
  if (typeof mediaType !== "string" || !mediaType.trim()) return false;
  const type = mediaType.trim().toLowerCase();
  return SUPPORTED_PREFIXES.some((p) => type.startsWith(p)) || SUPPORTED_EXACT.has(type);
}

/**
 * Media that BQ Sqwad AI itself stored (generated images, videos, posters,
 * Studio files, Firebase Storage objects). These references are app-relative or
 * use a storage scheme, so they are NOT public absolute URLs — but they are
 * perfectly legitimate and must survive every reload. They are never dropped;
 * on the server they are turned into absolute links against the app origin.
 */
export function isStoredMediaReference(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const value = url.trim();
  if (!value) return false;
  if (/^gs:\/\//i.test(value)) return true;
  // App-served signed media and storage paths ("/api/file/...", "/storage/...").
  return value.startsWith("/") && !value.startsWith("//");
}

/**
 * A usable attachment URL is an absolute http(s) URL, an inline data: URL with
 * real payload, or a stored BQ Sqwad AI media reference. Only genuinely
 * malformed values are rejected: empty strings, blob: URLs (dead after a
 * reload), javascript: and anything unparseable.
 */
export function isUsableAttachmentUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const value = url.trim();
  if (!value) return false;
  if (/^(blob|javascript|about):/i.test(value)) return false;

  if (value.startsWith("data:")) {
    const comma = value.indexOf(",");
    return comma > 5 && value.length - comma > 32;
  }

  if (isStoredMediaReference(value)) return true;

  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return Boolean(parsed.hostname) && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * Absolute form of an attachment URL. Stored BQ Sqwad AI media keeps its
 * durable path and is only resolved against the app origin when an absolute
 * link is required (model calls). `gs://` references stay untouched.
 */
export function resolveAttachmentUrl(url: string, origin?: string): string {
  const value = url.trim();
  if (!origin) return value;
  if (!value.startsWith("/") || value.startsWith("//")) return value;
  try {
    return new URL(value, origin).toString();
  } catch {
    return value;
  }
}

type AnyPart = Record<string, unknown>;

function partUrl(part: AnyPart): unknown {
  const data = part["data"] as AnyPart | undefined;
  return part["url"] ?? data?.["url"];
}

function partMedia(part: AnyPart): unknown {
  const data = part["data"] as AnyPart | undefined;
  return part["mediaType"] ?? part["contentType"] ?? data?.["mediaType"] ?? data?.["contentType"];
}

function partName(part: AnyPart): string {
  const data = part["data"] as AnyPart | undefined;
  const name = part["filename"] ?? part["name"] ?? data?.["name"];
  return typeof name === "string" && name.trim() ? name.trim().slice(0, 120) : "a file";
}

/** Best-effort media type for stored media that lost its metadata. */
function guessMediaType(url: string, name: string): string {
  const probe = `${url.split("?")[0] ?? ""} ${name}`.toLowerCase();
  if (/\.(png)\b/.test(probe)) return "image/png";
  if (/\.(jpe?g)\b/.test(probe)) return "image/jpeg";
  if (/\.(webp)\b/.test(probe)) return "image/webp";
  if (/\.(gif)\b/.test(probe)) return "image/gif";
  if (/\.(mp4|m4v)\b/.test(probe)) return "video/mp4";
  if (/\.(webm)\b/.test(probe)) return "video/webm";
  if (/\.(mp3|m4a|wav|ogg)\b/.test(probe)) return "audio/mpeg";
  if (/\.(pdf)\b/.test(probe)) return "application/pdf";
  return "application/octet-stream";
}

export type SanitizeOptions = {
  /** When given, app-relative stored media links are made absolute. */
  origin?: string;
};

/**
 * Sanitizes one message's parts.
 *
 * Three distinct categories, deliberately treated differently:
 *  1. malformed (empty / blob: / unparseable)      → discarded with a note
 *  2. valid but momentarily unreachable            → KEPT (never fetched here)
 *  3. stored BQ Sqwad AI media ("/api/file/…", gs:)→ KEPT, always
 */
export function sanitizeMessageParts(parts: unknown, options: SanitizeOptions = {}): AnyPart[] {
  if (!Array.isArray(parts)) return [];
  const clean: AnyPart[] = [];
  const dropped: string[] = [];

  for (const raw of parts) {
    if (!raw || typeof raw !== "object") continue;
    const part = raw as AnyPart;
    const type = part["type"];

    if (type !== "file") {
      if (typeof type === "string") clean.push(part);
      continue;
    }

    const url = partUrl(part);
    const media = partMedia(part);
    if (!isUsableAttachmentUrl(url)) {
      dropped.push(partName(part));
      continue;
    }

    const rawUrl = String(url).trim();
    const stored = isStoredMediaReference(rawUrl);
    const name = partName(part);
    // Missing/unknown metadata on stored media is repaired, never a reason to
    // delete it. Only an uploaded file with an unsupported type is skipped.
    let mediaType = isSupportedMediaType(media)
      ? String(media).trim().toLowerCase()
      : guessMediaType(rawUrl, name);
    if (!isSupportedMediaType(mediaType)) {
      if (!stored) {
        dropped.push(name);
        continue;
      }
      mediaType = "application/octet-stream";
    }

    // Normalise to the shape the AI SDK expects, so old records with the URL
    // nested under `data` still work.
    clean.push({
      type: "file",
      url: resolveAttachmentUrl(rawUrl, options.origin),
      mediaType,
      filename: name,
    });
  }

  if (dropped.length > 0) {
    clean.push({
      type: "text",
      text: `[Note: ${dropped.length} earlier attachment${dropped.length > 1 ? "s" : ""} (${dropped
        .slice(0, 3)
        .join(", ")}) are no longer available and were skipped.]`,
    });
  }

  return clean;
}

/**
 * Sanitizes a whole conversation. Messages missing an id or role are repaired
 * (never deleted) and messages left with nothing at all are dropped so the
 * runtime cannot receive an empty turn.
 */
export function sanitizeChatMessages<T>(messages: unknown, options: SanitizeOptions = {}): T[] {
  if (!Array.isArray(messages)) return [];
  const seen = new Set<string>();
  const out: AnyPart[] = [];

  messages.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") return;
    const message = { ...(raw as AnyPart) };
    const role = message["role"];
    if (role !== "user" && role !== "assistant" && role !== "system") return;

    let parts = sanitizeMessageParts(message["parts"], options);
    if (parts.length === 0) {
      const content = message["content"];
      if (typeof content === "string" && content.trim()) {
        parts = [{ type: "text", text: content }];
      } else {
        return;
      }
    }
    message["parts"] = parts;

    const id = message["id"];
    let messageId = typeof id === "string" && id.trim() ? id.trim() : `m_${index}_${role}`;
    while (seen.has(messageId)) messageId = `${messageId}_${index}`;
    seen.add(messageId);
    message["id"] = messageId;

    if (!message["createdAt"]) message["createdAt"] = new Date();

    out.push(message);
  });

  return out as T[];
}

/** Attachments sent alongside the latest turn, filtered the same way. */
export function sanitizeAttachmentList(
  attachments: unknown,
  options: SanitizeOptions = {},
): Array<{ name: string; contentType: string; url: string }> {
  if (!Array.isArray(attachments)) return [];
  const clean: Array<{ name: string; contentType: string; url: string }> = [];
  for (const raw of attachments) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as AnyPart;
    const url = item["url"];
    const contentType = item["contentType"] ?? item["mediaType"];
    if (!isUsableAttachmentUrl(url)) continue;
    const rawUrl = String(url).trim();
    const name = partName(item);
    const type = isSupportedMediaType(contentType)
      ? String(contentType).trim().toLowerCase()
      : guessMediaType(rawUrl, name);
    if (!isSupportedMediaType(type) && !isStoredMediaReference(rawUrl)) continue;
    clean.push({
      name,
      contentType: type,
      url: resolveAttachmentUrl(rawUrl, options.origin),
    });
  }
  return clean.slice(0, 10);
}
