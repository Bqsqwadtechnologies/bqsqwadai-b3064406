/**
 * Native File Box bridge.
 *
 * This route deliberately proxies the existing authenticated Worker file APIs:
 * file bytes stay in the existing object store and metadata stays in the same
 * Firestore records. It does not create a second storage implementation.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";

const WORKER = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

function workerPath(request: Request): { path: string; binaryUpload: boolean } | null {
  const url = new URL(request.url);
  const action = String(url.searchParams.get("action") || "");
  const id = String(url.searchParams.get("id") || "");
  if (request.method === "GET") {
    if (action === "download" && /^[A-Za-z0-9_-]{1,160}$/.test(id)) {
      return { path: "/file-box/download?id=" + encodeURIComponent(id), binaryUpload: false };
    }
    if (!action) return { path: "/file-box", binaryUpload: false };
    return null;
  }
  if (request.method === "DELETE") {
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) return null;
    return { path: "/file-box?id=" + encodeURIComponent(id), binaryUpload: false };
  }
  if (request.method !== "POST") return null;
  if (action === "upload") {
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) return null;
    return { path: "/file-box/upload?id=" + encodeURIComponent(id), binaryUpload: true };
  }
  if (action === "upload-url") return { path: "/file-box/upload-url", binaryUpload: false };
  if (action === "finalize") return { path: "/file-box/finalize", binaryUpload: false };
  if (action === "metadata") return { path: "/file-box/metadata", binaryUpload: false };
  if (action === "settings") return { path: "/file-box/settings", binaryUpload: false };
  if (action === "save") return { path: "/file-box", binaryUpload: false };
  return null;
}

export const Route = createFileRoute("/api/native/files")({
  server: {
    handlers: {
      GET: async ({ request }) => withNativeUser(request, async () => proxy(request)),
      POST: async ({ request }) => withNativeUser(request, async () => proxy(request)),
      DELETE: async ({ request }) => withNativeUser(request, async () => proxy(request)),
    },
  },
});

async function proxy(request: Request): Promise<Response> {
  const mapped = workerPath(request);
  if (!mapped) return Response.json({ error: "Unsupported File Box operation." }, { status: 400 });
  const authorization = request.headers.get("authorization");
  if (!authorization) return Response.json({ error: "Sign in required." }, { status: 401 });
  const headers = new Headers({ Authorization: authorization, Accept: "application/json" });
  let body: ArrayBuffer | undefined;
  if (request.method === "POST") {
    if (mapped.binaryUpload) {
      body = await request.arrayBuffer();
      const size = body.byteLength;
      if (size <= 0 || size > 25 * 1024 * 1024) return Response.json({ error: "File size must be between 1 byte and 25 MB." }, { status: 413 });
      headers.set("Content-Type", request.headers.get("content-type") || "application/octet-stream");
      headers.set("X-BQ-Content-Length", String(size));
      const checksum = request.headers.get("x-bq-content-sha1");
      if (checksum) headers.set("X-BQ-Content-SHA1", checksum);
    } else {
      body = await request.arrayBuffer();
      if (body.byteLength > 64 * 1024) return Response.json({ error: "File Box metadata request is too large." }, { status: 413 });
      headers.set("Content-Type", "application/json");
    }
  }
  const upstream = await fetch(WORKER + mapped.path, {
    method: request.method,
    headers,
    ...(body ? { body } : {}),
    signal: AbortSignal.timeout(mapped.binaryUpload ? 120000 : 15000),
  });
  const responseHeaders = new Headers();
  for (const key of ["content-type", "content-disposition", "cache-control"]) {
    const value = upstream.headers.get(key);
    if (value) responseHeaders.set(key, value);
  }
  responseHeaders.set("cache-control", "private, no-store");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
