/**
 * Shared storage transport. New uploads use Firebase Storage; legacy Supabase
 * objects remain readable/deletable when the old storage credentials still
 * exist, so previously saved links do not silently change meaning.
 */
import {
  objectExists as firebaseObjectExists,
  downloadObject as downloadFirebaseObject,
  deleteObjects as deleteFirebaseObjects,
} from "./gcs-storage.server";

const LEGACY_BUCKET = "generations";

function legacyConfig(): { base: string; key: string } | null {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return base && key ? { base: base.replace(/\/+$/, ""), key } : null;
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function legacyUrl(base: string, path: string): string {
  return `${base}/storage/v1/object/${LEGACY_BUCKET}/${encodePath(path)}`;
}

export async function createSignedUploadUrl(path: string): Promise<string> {
  if (!path.startsWith("firebase/")) throw new Error("New uploads must use the Firebase Storage path prefix.");
  const expiresAt = Date.now() + 60 * 60 * 1000;
  const { signStorageUploadPath } = await import("./gcs-storage.server");
  const token = await signStorageUploadPath(path, expiresAt);
  return `/api/file/${path.split("/").map(encodeURIComponent).join("/")}?upload=1&exp=${expiresAt}&t=${token}`;
}

export async function objectExists(path: string): Promise<{ exists: boolean; sizeBytes: number }> {
  if (path.startsWith("firebase/")) return firebaseObjectExists(path);
  const config = legacyConfig();
  if (!config) return { exists: false, sizeBytes: 0 };
  const response = await fetch(legacyUrl(config.base, path), {
    method: "HEAD",
    headers: { authorization: `Bearer ${config.key}`, apikey: config.key },
  });
  if (!response.ok) return { exists: false, sizeBytes: 0 };
  return { exists: true, sizeBytes: Number(response.headers.get("content-length") ?? 0) };
}

export async function downloadObject(path: string): Promise<ArrayBuffer> {
  if (path.startsWith("firebase/")) return downloadFirebaseObject(path);
  const config = legacyConfig();
  if (!config) throw new Error("This older file is unavailable until its original storage is connected.");
  const response = await fetch(legacyUrl(config.base, path), {
    headers: { authorization: `Bearer ${config.key}`, apikey: config.key },
  });
  if (!response.ok) throw new Error(`Storage could not return the requested file (${response.status}).`);
  return response.arrayBuffer();
}

export async function deleteObjects(paths: string[]): Promise<void> {
  const firebasePaths = paths.filter((path) => path.startsWith("firebase/"));
  const legacyPaths = paths.filter((path) => !path.startsWith("firebase/"));
  if (firebasePaths.length) await deleteFirebaseObjects(firebasePaths);
  if (!legacyPaths.length) return;
  const config = legacyConfig();
  if (!config) return;
  const response = await fetch(`${config.base}/storage/v1/object/${LEGACY_BUCKET}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${config.key}`, apikey: config.key, "content-type": "application/json" },
    body: JSON.stringify({ prefixes: legacyPaths }),
  });
  if (!response.ok) throw new Error(`Could not delete older stored files (${response.status}).`);
}
