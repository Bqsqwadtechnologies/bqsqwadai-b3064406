/**
 * Private Lovable Cloud (Supabase Storage) transport for new media.
 * Legacy Firebase and generations objects remain readable for existing records.
 * This module is server-only: the service-role key is never returned to clients.
 */
import {
  objectExists as firebaseObjectExists,
  downloadObject as downloadFirebaseObject,
  deleteObjects as deleteFirebaseObjects,
} from "./gcs-storage.server";

const LEGACY_BUCKET = "generations";
const ACTIVE_BUCKETS = new Set(["photo", "files", "documents", "ai-training"]);

function config(): { base: string; key: string } {
  const base = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Private media storage is not configured.");
  return { base, key };
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function parsePrivatePath(path: string): { bucket: string; objectPath: string } {
  const [prefix, bucket, ...segments] = path.split("/");
  if (prefix !== "supabase" || !ACTIVE_BUCKETS.has(bucket) || segments.length < 4) {
    throw new Error("Invalid private media path.");
  }
  if (segments.some((part) => !part || part === "." || part === ".." || /[\\\\\u0000-\u001f]/.test(part))) {
    throw new Error("Invalid private media path.");
  }
  if (segments[0] !== "users" || !segments[1]) throw new Error("Private media must be owner-scoped.");
  return { bucket, objectPath: segments.join("/") };
}

function legacyUrl(base: string, path: string): string {
  return `${base}/storage/v1/object/${LEGACY_BUCKET}/${encodePath(path)}`;
}

function headers(key: string): Record<string, string> {
  return { authorization: `Bearer ${key}`, apikey: key };
}

export async function createSignedUploadUrl(path: string): Promise<string> {
  if (path.startsWith("supabase/")) {
    parsePrivatePath(path);
  } else if (!path.startsWith("firebase/agent-training/")) {
    throw new Error("Invalid private media path.");
  }
  const expiresAt = Date.now() + 60 * 60 * 1000;
  const { signStorageUploadPath } = await import("./gcs-storage.server");
  const token = await signStorageUploadPath(path, expiresAt);
  return `/api/file/${path.split("/").map(encodeURIComponent).join("/")}?upload=1&exp=${expiresAt}&t=${token}`;
}

export async function uploadPrivateObject(
  bucket: string,
  objectPath: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  if (!ACTIVE_BUCKETS.has(bucket)) throw new Error("Storage bucket is not approved for new media.");
  const fullPath = `supabase/${bucket}/${objectPath}`;
  const parsed = parsePrivatePath(fullPath);
  if (bytes.byteLength <= 0 || bytes.byteLength > 2 * 1024 * 1024 * 1024) {
    throw new Error("Media file size is outside the allowed range.");
  }
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(contentType)) {
    throw new Error("Invalid media content type.");
  }
  const { base, key } = config();
  const response = await fetch(
    `${base}/storage/v1/object/${parsed.bucket}/${encodePath(parsed.objectPath)}`,
    {
      method: "POST",
      headers: { ...headers(key), "content-type": contentType, "x-upsert": "false" },
      body: bytes as BodyInit,
    },
  );
  if (!response.ok) {
    throw new Error(`Private media upload failed (HTTP ${response.status}).`);
  }
}

export async function objectExists(path: string): Promise<{ exists: boolean; sizeBytes: number }> {
  if (path.startsWith("firebase/")) return firebaseObjectExists(path);
  if (path.startsWith("supabase/")) {
    const { bucket, objectPath } = parsePrivatePath(path);
    const { base, key } = config();
    const response = await fetch(`${base}/storage/v1/object/info/${bucket}/${encodePath(objectPath)}`, {
      headers: headers(key),
    });
    if (response.status === 404) return { exists: false, sizeBytes: 0 };
    if (!response.ok) throw new Error(`Private media metadata check failed (HTTP ${response.status}).`);
    const metadata = await response.json() as { size?: number | string };
    return { exists: true, sizeBytes: Math.max(0, Number(metadata.size || 0)) };
  }
  const { base, key } = config();
  const response = await fetch(legacyUrl(base, path), { method: "HEAD", headers: headers(key) });
  if (!response.ok) return { exists: false, sizeBytes: 0 };
  return { exists: true, sizeBytes: Number(response.headers.get("content-length") ?? 0) };
}

export async function downloadObject(path: string): Promise<ArrayBuffer> {
  if (path.startsWith("firebase/")) return downloadFirebaseObject(path);
  if (path.startsWith("supabase/")) {
    const { bucket, objectPath } = parsePrivatePath(path);
    const { base, key } = config();
    const response = await fetch(`${base}/storage/v1/object/${bucket}/${encodePath(objectPath)}`, {
      headers: headers(key),
    });
    if (!response.ok) throw new Error(`Private media download failed (HTTP ${response.status}).`);
    return response.arrayBuffer();
  }
  const { base, key } = config();
  const response = await fetch(legacyUrl(base, path), { headers: headers(key) });
  if (!response.ok) throw new Error(`Legacy media download failed (HTTP ${response.status}).`);
  return response.arrayBuffer();
}

export async function deleteObjects(paths: string[]): Promise<void> {
  const firebasePaths = paths.filter((path) => path.startsWith("firebase/"));
  const privatePaths = paths.filter((path) => path.startsWith("supabase/"));
  const legacyPaths = paths.filter((path) => !path.startsWith("firebase/") && !path.startsWith("supabase/"));
  if (firebasePaths.length) await deleteFirebaseObjects(firebasePaths);
  if (privatePaths.length === 0 && legacyPaths.length === 0) return;
  const { base, key } = config();
  await Promise.all(privatePaths.map(async (path) => {
    const { bucket, objectPath } = parsePrivatePath(path);
    const response = await fetch(`${base}/storage/v1/object/${bucket}/${encodePath(objectPath)}`, {
      method: "DELETE", headers: headers(key),
    });
    if (!response.ok && response.status !== 404) throw new Error(`Private media delete failed (HTTP ${response.status}).`);
  }));
  if (legacyPaths.length) {
    const response = await fetch(`${base}/storage/v1/object/${LEGACY_BUCKET}`, {
      method: "DELETE",
      headers: { ...headers(key), "content-type": "application/json" },
      body: JSON.stringify({ prefixes: legacyPaths }),
    });
    if (!response.ok) throw new Error(`Could not delete older stored files (HTTP ${response.status}).`);
  }
}
