/**
 * Firebase Storage / Google Cloud Storage transport for server-side Studio
 * uploads. Uses the existing Firebase service account; no Supabase project or
 * service-role secret is required.
 */
import { createHash, createSign } from "node:crypto";
import { getAccessToken, getStorageSigningCredentials } from "./firebase-admin.server";

export const FIREBASE_STORAGE_BUCKET = "bqsqwadai.firebasestorage.app";
const GCS = "https://storage.googleapis.com";

function encodeObjectPath(path: string): string {
  const safe = path.split("/").filter((part) => part && part !== "." && part !== "..");
  if (safe.length === 0 || safe.length !== path.split("/").length) {
    throw new Error("Invalid storage object path.");
  }
  return safe.map((part) => encodeURIComponent(part)).join("/");
}

function rfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    "%" + character.charCodeAt(0).toString(16).toUpperCase(),
  );
}

function utcStamp(date: Date): { timestamp: string; date: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { timestamp: iso, date: iso.slice(0, 8) };
}

/** Short-lived V4-signed PUT URL; the service-account key never reaches clients. */
export async function createSignedUploadUrl(path: string): Promise<string> {
  const { clientEmail, privateKey } = getStorageSigningCredentials();
  const objectPath = encodeObjectPath(path);
  const { timestamp, date } = utcStamp(new Date());
  const credential = `${clientEmail}/${date}/auto/storage/goog4_request`;
  const parameters: Array<[string, string]> = [
    ["X-Goog-Algorithm", "GOOG4-RSA-SHA256"],
    ["X-Goog-Credential", credential],
    ["X-Goog-Date", timestamp],
    ["X-Goog-Expires", "3600"],
    ["X-Goog-SignedHeaders", "host"],
  ];
  const canonicalQuery = parameters
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${rfc3986(key)}=${rfc3986(value)}`)
    .join("&");
  const canonicalUri = `/${FIREBASE_STORAGE_BUCKET}/${objectPath}`;
  const canonicalRequest = [
    "PUT",
    canonicalUri,
    canonicalQuery,
    "host:storage.googleapis.com",
    "",
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "GOOG4-RSA-SHA256",
    timestamp,
    `${date}/auto/storage/goog4_request`,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const signature = createSign("RSA-SHA256").update(stringToSign).sign(privateKey, "hex");
  return `${GCS}${canonicalUri}?${canonicalQuery}&X-Goog-Signature=${signature}`;
}

export function storageSigningSecret(): string {
  return getStorageSigningCredentials().privateKey;
}

/** Time-limited HMAC for the same-origin streaming upload proxy. */
export async function signStorageUploadPath(path: string, expiresAt: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`bq-studio-upload:${storageSigningSecret()}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${path}\\n${expiresAt}`),
  );
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 40);
}

export function storageObjectUrl(path: string): string {
  return `${GCS}/${FIREBASE_STORAGE_BUCKET}/${encodeObjectPath(path)}`;
}

export async function storageAuthHeaders(): Promise<Record<string, string>> {
  return { authorization: `Bearer ${await getAccessToken()}` };
}

export async function objectExists(path: string): Promise<{ exists: boolean; sizeBytes: number }> {
  const response = await fetch(
    `${GCS}/storage/v1/b/${FIREBASE_STORAGE_BUCKET}/o/${encodeURIComponent(path)}`,
    { headers: await storageAuthHeaders() },
  );
  if (response.status === 404) return { exists: false, sizeBytes: 0 };
  if (!response.ok) throw new Error(`Storage metadata check failed (${response.status}).`);
  const metadata = await response.json() as { size?: string | number };
  return { exists: true, sizeBytes: Math.max(0, Number(metadata.size || 0)) };
}

export async function downloadObject(path: string): Promise<ArrayBuffer> {
  const response = await fetch(
    `${GCS}/storage/v1/b/${FIREBASE_STORAGE_BUCKET}/o/${encodeURIComponent(path)}?alt=media`,
    { headers: await storageAuthHeaders() },
  );
  if (!response.ok) throw new Error(`Storage could not return the requested file (${response.status}).`);
  return response.arrayBuffer();
}

export async function uploadObjectStream(
  path: string,
  body: ReadableStream<Uint8Array> | null,
  contentType: string,
): Promise<void> {
  if (!body) throw new Error("Upload body is empty.");
  const response = await fetch(
    `${GCS}/upload/storage/v1/b/${FIREBASE_STORAGE_BUCKET}/o?uploadType=media&name=${encodeURIComponent(path)}`,
    {
      method: "POST",
      headers: { ...(await storageAuthHeaders()), "content-type": contentType || "application/octet-stream" },
      body: body as any,
      duplex: "half",
    } as RequestInit & { duplex: "half" },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Could not save the uploaded file (${response.status}). ${detail.slice(0, 160)}`.trim());
  }
}

export async function uploadObject(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const response = await fetch(
    `${GCS}/upload/storage/v1/b/${FIREBASE_STORAGE_BUCKET}/o?uploadType=media&name=${encodeURIComponent(path)}`,
    {
      method: "POST",
      headers: { ...(await storageAuthHeaders()), "content-type": contentType || "application/octet-stream" },
      body: bytes as any,
    },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Could not save the generated file (${response.status}). ${detail.slice(0, 160)}`.trim());
  }
}

export async function deleteObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const headers = await storageAuthHeaders();
  await Promise.all(paths.map(async (path) => {
    const response = await fetch(
      `${GCS}/storage/v1/b/${FIREBASE_STORAGE_BUCKET}/o/${encodeURIComponent(path)}`,
      { method: "DELETE", headers },
    );
    if (!response.ok && response.status !== 404) {
      throw new Error(`Could not delete a stored file (${response.status}).`);
    }
  }));
}
