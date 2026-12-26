/**
 * A11: PDF and ZIP (and plain text/code) attachments in workspace chat.
 * Images still go to the model directly; these are saved into the
 * workspace's uploads/ folder and the agent is told where to find them.
 */
export const UPLOAD_DIR = "uploads";
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOADS = 4;

export type UploadKind = "pdf" | "zip" | "text";

const TEXT_EXT =
  /\.(txt|md|csv|json|ya?ml|xml|html?|css|js|jsx|ts|tsx|py|kt|java|gd|rs|go|rb|php|sql|sh|toml|ini|env\.example)$/i;

/** What kind of attachment this is, or null if it is not accepted here. */
export function uploadKind(name: string, mediaType = ""): UploadKind | null {
  const n = name.toLowerCase();
  if (mediaType === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (/zip/.test(mediaType) || n.endsWith(".zip")) return "zip";
  if (mediaType.startsWith("text/") || TEXT_EXT.test(n)) return "text";
  return null;
}

/** Safe single file name: no folders, no dots at the start, limited characters. */
export function safeUploadName(name: string): string {
  const base = String(name).split(/[\\/]/).pop() ?? "";
  const clean = base
    .replace(/[^A-Za-z0-9._ -]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/^[.-]+/, "")
    .replace(/-+/g, "-")
    .slice(-80);
  return clean || "file";
}

/** Folder a ZIP is unpacked into: uploads/<name without .zip>. */
export function zipFolder(fileName: string): string {
  return `${UPLOAD_DIR}/${safeUploadName(fileName).replace(/\.zip$/i, "") || "archive"}`;
}

export type UploadResult = {
  name: string;
  kind: UploadKind;
  path: string;
  /** Where a ZIP was unpacked, or the extracted text of a PDF. */
  extracted?: string;
  entries?: string[];
  note?: string;
};

/** The line added to the person's message so the agent knows what was attached. */
export function describeUploads(list: UploadResult[]): string {
  if (!list.length) return "";
  const lines = list.map((u) => {
    if (u.kind === "zip")
      return `- ${u.name}: unpacked into ${u.extracted ?? u.path}${u.entries?.length ? ` (${u.entries.length}${u.entries.length >= 40 ? "+" : ""} files, e.g. ${u.entries.slice(0, 5).join(", ")})` : ""}`;
    if (u.kind === "pdf")
      return `- ${u.name}: saved at ${u.path}${u.extracted ? `; its text is in ${u.extracted}` : ""}`;
    return `- ${u.name}: saved at ${u.path}`;
  });
  return `\n\n[Attached files, saved in the workspace — read them with your file tools]\n${lines.join("\n")}`;
}
