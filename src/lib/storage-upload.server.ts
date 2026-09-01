/**
 * Signed direct-to-storage uploads (server only).
 *
 * The browser never receives the storage service key: it receives a short-lived
 * signed URL that only allows a PUT to one exact object path. `objectExists`
 * is used to verify an upload actually landed before anything is charged.
 */

const BUCKET = "generations";

function storageConfig(): { base: string; key: string } {
  const base = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!base || !key) throw new Error("File storage is not configured on this server.");
  return { base: base.replace(/\/+$/, ""), key };
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

/** Returns a URL the browser can PUT the file bytes to, with no credentials. */
export async function createSignedUploadUrl(path: string): Promise<string> {
  const { base, key } = storageConfig();
  const res = await fetch(`${base}/storage/v1/object/upload/sign/${BUCKET}/${encodePath(path)}`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, apikey: key, "content-type": "application/json" },
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Storage refused the upload request (${res.status}). ${detail.slice(0, 160)}`.trim(),
    );
  }
  const body = (await res.json()) as { url?: string; signedURL?: string; token?: string };
  const relative = body.url ?? body.signedURL;
  if (relative) {
    return `${base}/storage/v1${relative.startsWith("/") ? "" : "/"}${relative.replace(/^\/storage\/v1/, "")}`;
  }
  if (body.token) {
    return `${base}/storage/v1/object/upload/sign/${BUCKET}/${encodePath(path)}?token=${encodeURIComponent(body.token)}`;
  }
  throw new Error("Storage did not return an upload URL.");
}

/** Confirms an object is really stored, and how large it is. */
export async function objectExists(
  path: string,
): Promise<{ exists: boolean; sizeBytes: number }> {
  const { base, key } = storageConfig();
  const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${encodePath(path)}`, {
    method: "HEAD",
    headers: { authorization: `Bearer ${key}`, apikey: key },
  });
  if (!res.ok) return { exists: false, sizeBytes: 0 };
  return { exists: true, sizeBytes: Number(res.headers.get("content-length") ?? 0) };
}

/** Reads one stored object's bytes (server only — used to stream parts onward). */
export async function downloadObject(path: string): Promise<ArrayBuffer> {
  const { base, key } = storageConfig();
  const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${encodePath(path)}`, {
    headers: { authorization: `Bearer ${key}`, apikey: key },
  });
  if (!res.ok) {
    throw new Error(`Storage could not return ${path} (${res.status}).`);
  }
  return res.arrayBuffer();
}

/** Deletes stored objects (used when training material is removed). */
export async function deleteObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { base, key } = storageConfig();
  await fetch(`${base}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${key}`, apikey: key, "content-type": "application/json" },
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => undefined);
}
