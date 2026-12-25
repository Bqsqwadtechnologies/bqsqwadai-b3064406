/**
 * Native File Box API for the Android app, served by this website backend.
 * All logic lives in `file-box.server.ts`; this route only maps the actions.
 */
import { createFileRoute } from "@tanstack/react-router";
import { bearerToken, withNativeUser } from "@/lib/native-api.server";
import type { VerifiedUser } from "@/lib/firebase-admin.server";

const unsupported = () => Response.json({ error: "Unsupported File Box operation." }, { status: 400 });

async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  const raw = await request.arrayBuffer();
  if (raw.byteLength > 64 * 1024) return Response.json({ error: "File Box metadata request is too large." }, { status: 413 });
  try {
    const parsed = JSON.parse(new TextDecoder().decode(raw) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
}

export async function handleFileBox(request: Request, user: VerifiedUser): Promise<Response> {
  const fileBox = await import("@/lib/file-box.server");
  const url = new URL(request.url);
  const action = String(url.searchParams.get("action") || "");
  const id = String(url.searchParams.get("id") || "").trim();
  if (request.method === "GET") {
    if (action === "download") return fileBox.downloadItem(user, id, bearerToken(request));
    if (!action) return fileBox.listFileBox(user);
    return unsupported();
  }
  if (request.method === "DELETE") return fileBox.deleteItem(user, id);
  if (request.method !== "POST") return unsupported();
  if (action === "upload") return fileBox.receiveUpload(user, id, request);
  const body = await readJson(request);
  if (body instanceof Response) return body;
  if (action === "upload-url") return fileBox.createUploadTicket(user, body);
  if (action === "finalize") return fileBox.finalizeUpload(user, body);
  if (action === "metadata") return fileBox.saveMetadata(user, body);
  if (action === "settings") return fileBox.saveSettings(user, body);
  if (action === "save") return fileBox.saveTextItem(user, body);
  return unsupported();
}

export const Route = createFileRoute("/api/native/files")({
  server: {
    handlers: {
      GET: async ({ request }) => withNativeUser(request, (user) => handleFileBox(request, user)),
      POST: async ({ request }) => withNativeUser(request, (user) => handleFileBox(request, user)),
      DELETE: async ({ request }) => withNativeUser(request, (user) => handleFileBox(request, user)),
    },
  },
});
