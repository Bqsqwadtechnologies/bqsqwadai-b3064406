/**
 * Team Chat member-message pricing (credits). Shared by the server charge and
 * the composer's price preview so both always agree. Exact rates:
 *   text  0.00003 per line (minimum one line when text is present)
 *   audio 0.00001 per started 30 seconds
 *   image 0.00002 per photo
 *   video 0.00003 per started minute
 *   file  0.00004 per document
 * Totals are rounded to five decimals.
 */
export const TEAM_MESSAGE_RATES = Object.freeze({
  textLine: 0.00003,
  audioPer30s: 0.00001,
  image: 0.00002,
  videoPerMinute: 0.00003,
  file: 0.00004,
});

export type TeamAttachmentInput = {
  id?: unknown;
  name?: unknown;
  mimeType?: unknown;
  url?: unknown;
  size?: unknown;
  durationSec?: unknown;
};

export type TeamAttachment = {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  size?: number;
  durationSec?: number;
};

export const MAX_TEAM_ATTACHMENTS = 6;
const MAX_MEDIA_DURATION_SEC = 30 * 60;
const STORAGE_BUCKET = /^bqsqwadai\.(firebasestorage\.app|appspot\.com)$/;

export function roundTeamPrice(value: number): number {
  return Math.round(value * 100_000) / 100_000;
}

export function calculateTeamMessagePrice(input: {
  text?: string;
  attachments?: Array<Pick<TeamAttachment, "mimeType" | "durationSec">>;
}): number {
  let price = 0;
  const trimmed = String(input.text ?? "").trim();
  if (trimmed.length > 0) {
    price += Math.max(1, trimmed.split(/\r\n|\r|\n/).length) * TEAM_MESSAGE_RATES.textLine;
  }
  for (const att of input.attachments ?? []) {
    const mime = String(att.mimeType ?? "").toLowerCase();
    const duration = Number(att.durationSec);
    if (mime.startsWith("audio/")) {
      const seconds = Number.isFinite(duration) && duration > 0 ? duration : 30;
      price += Math.max(1, Math.ceil(seconds / 30)) * TEAM_MESSAGE_RATES.audioPer30s;
    } else if (mime.startsWith("image/")) {
      price += TEAM_MESSAGE_RATES.image;
    } else if (mime.startsWith("video/")) {
      const seconds = Number.isFinite(duration) && duration > 0 ? duration : 60;
      price += Math.max(1, Math.ceil(seconds / 60)) * TEAM_MESSAGE_RATES.videoPerMinute;
    } else {
      price += TEAM_MESSAGE_RATES.file;
    }
  }
  return roundTeamPrice(price);
}

/**
 * Accept only files the sender uploaded to their own `users/{uid}/uploads/`
 * folder in the app's Firebase Storage bucket. Foreign links, other users'
 * objects and malformed entries are rejected.
 */
export function sanitizeTeamAttachments(raw: unknown, uid: string): TeamAttachment[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error("Attachments must be a list.");
  if (raw.length > MAX_TEAM_ATTACHMENTS) {
    throw new Error(`Send up to ${MAX_TEAM_ATTACHMENTS} attachments per message.`);
  }
  const ownPrefix = `users/${uid}/uploads/`;
  return raw.map((entry: TeamAttachmentInput) => {
    const url = String(entry?.url ?? "");
    let parsed: URL | null = null;
    try {
      parsed = new URL(url);
    } catch {
      parsed = null;
    }
    const match =
      parsed && parsed.protocol === "https:" && parsed.hostname === "firebasestorage.googleapis.com"
        ? parsed.pathname.match(/^\/v0\/b\/([^/]+)\/o\/(.+)$/)
        : null;
    let objectPath = "";
    try {
      objectPath = match ? decodeURIComponent(match[2]) : "";
    } catch {
      objectPath = "";
    }
    if (!match || !STORAGE_BUCKET.test(match[1]) || !objectPath.startsWith(ownPrefix) || objectPath.includes("..")) {
      throw new Error("Attachments must be uploaded from this app before sending.");
    }
    const mimeType = String(entry?.mimeType ?? "").toLowerCase().slice(0, 100);
    if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mimeType)) throw new Error("Attachment type is not supported.");
    const clean: TeamAttachment = {
      id:
        String(entry?.id ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) ||
        Math.random().toString(36).slice(2, 14),
      name: String(entry?.name ?? "").slice(0, 120) || (mimeType.startsWith("audio/") ? "Voice Note" : "Attachment"),
      mimeType,
      url,
    };
    const size = Number(entry?.size);
    if (Number.isFinite(size) && size > 0) clean.size = Math.min(Math.floor(size), 50 * 1024 * 1024);
    const duration = Number(entry?.durationSec);
    if ((mimeType.startsWith("audio/") || mimeType.startsWith("video/")) && Number.isFinite(duration) && duration > 0) {
      clean.durationSec = Math.min(MAX_MEDIA_DURATION_SEC, Math.round(duration * 10) / 10);
    }
    return clean;
  });
}
