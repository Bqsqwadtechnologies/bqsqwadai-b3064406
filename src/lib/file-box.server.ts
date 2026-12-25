/**
 * File Box, served directly by this website backend.
 *
 * Same shared records the legacy Worker used, so files saved from either side
 * stay visible everywhere:
 * - `fileBox/{uid}`                      the list (max 8 items, retention days)
 * - `fileBoxUploads/{id}`                pending upload tickets
 * - `fileBoxUploadCharges/{uid}_{id}`    one charge receipt per upload
 *
 * New file bytes are stored privately in this backend's `files` bucket under
 * `supabase/files/users/{uid}/file-box/...`. Older files whose bytes are still
 * in the legacy object store (paths starting `file-box/`) keep working: their
 * download is fetched server-side from the legacy service until those files
 * expire, and nothing else depends on it.
 */
import type { VerifiedUser } from "@/lib/firebase-admin.server";

export const FILE_BOX_MAX_BYTES = 25 * 1024 * 1024;
export const FILE_BOX_MAX_ITEMS = 8;
const RETENTION_CHOICES = [7, 14, 30, 90];
const DAY_MS = 86_400_000;
const LEGACY_BASE = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

type Item = Record<string, unknown>;
type Json = never;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

const admin = () => import("@/lib/firebase-admin.server");

const expiry = (item: Item) => Date.parse(String(item.expiresAt ?? ""));
const isLive = (item: Item, now: number) => Number.isFinite(expiry(item)) && expiry(item) > now;
const withoutContent = (item: Item) => {
  const { content: _content, ...rest } = item;
  return rest;
};

export function retainFileBoxItems(items: Item[]): Item[] {
  const stamp = (item: Item) => {
    const value = Date.parse(String(item?.createdAt ?? ""));
    return Number.isFinite(value) ? value : 0;
  };
  return items
    .filter((item) => item && typeof item === "object")
    .sort((a, b) => stamp(b) - stamp(a))
    .slice(0, FILE_BOX_MAX_ITEMS)
    .sort((a, b) => stamp(a) - stamp(b));
}

function itemsOf(doc: Record<string, unknown> | null): Item[] {
  return Array.isArray(doc?.items) ? (doc!.items as Item[]) : [];
}

async function defaultRetention(): Promise<number> {
  const { adminGetDoc } = await admin();
  const global = (await adminGetDoc("adminAdvancedOptions/fileBoxRetention").catch(() => null)) ?? {};
  const days = Number(global.defaultRetentionDays);
  return RETENTION_CHOICES.includes(days) ? days : 30;
}

function retentionFor(doc: Record<string, unknown> | null, fallback: number): number {
  const days = Number(doc?.retentionDays);
  return RETENTION_CHOICES.includes(days) ? days : fallback;
}

export function safeFileName(name: string, fallback = "upload"): string {
  // The private bucket path rules forbid underscores and backslashes in segments.
  return name.replace(/[^a-zA-Z0-9.-]/g, "-").replace(/^\.+/, "").slice(0, 120) || fallback;
}

/** Deletes stored bytes for evicted/expired items. Never fails the request. */
async function deleteStoredBytes(items: Item[]): Promise<void> {
  const paths = items
    .map((item) => String(item.objectPath ?? ""))
    .filter((path) => path.startsWith("supabase/"));
  if (!paths.length) return;
  const { deleteObjects } = await import("@/lib/storage-upload.server");
  await deleteObjects(paths).catch(() => undefined);
}

class NoChange {
  constructor(readonly result: unknown) {}
}

/**
 * Optimistic read-modify-write of `fileBox/{uid}`. An empty patch means
 * "nothing to change" and never reaches the database (an unmasked empty write
 * would replace the whole document).
 */
async function writeBox(uid: string, build: (doc: Record<string, unknown> | null) => { patch: Record<string, unknown>; result: unknown }) {
  const { adminUpdateAtomic } = await admin();
  try {
    return await adminUpdateAtomic(`fileBox/${uid}`, (doc) => {
      const { patch, result } = build(doc as Record<string, unknown> | null);
      if (!Object.keys(patch).length) throw new NoChange(result);
      return { patch: patch as unknown as Record<string, Json>, result };
    });
  } catch (error) {
    if (error instanceof NoChange) return error.result;
    throw error;
  }
}

// ---------------------------------------------------------------- list

export async function listFileBox(user: VerifiedUser): Promise<Response> {
  const { adminGetDoc } = await admin();
  const fallback = await defaultRetention();
  const doc = (await adminGetDoc(`fileBox/${user.uid}`)) as Record<string, unknown> | null;
  const now = Date.now();
  const existing = itemsOf(doc);
  let items = existing.filter((item) => isLive(item, now));
  const retentionDays = retentionFor(doc, fallback);
  if (doc && items.length !== existing.length) {
    try {
      const expired = await writeBox(user.uid, (current) => {
        const latest = itemsOf(current);
        const live = latest.filter((item) => isLive(item, now));
        return {
          patch: { uid: user.uid, items: live, retentionDays: retentionFor(current, fallback), updatedAt: new Date().toISOString() },
          result: { live, gone: latest.filter((item) => !isLive(item, now)) },
        };
      }) as { live: Item[]; gone: Item[] };
      items = expired.live;
      await deleteStoredBytes(expired.gone);
    } catch {
      // Another write won; return the live view without cleaning up.
    }
  }
  return json({ items, retentionDays, count: items.length });
}

// ---------------------------------------------------------------- upload

export async function createUploadTicket(user: VerifiedUser, body: Record<string, unknown>): Promise<Response> {
  const title = String(body.title ?? "").trim().slice(0, 180);
  const fileName = String(body.fileName ?? "").trim().slice(0, 160);
  const contentType = String(body.contentType || "application/octet-stream").trim().slice(0, 120);
  const size = Math.max(0, Number(body.size ?? 0));
  if (!title || !fileName || !size || !Number.isSafeInteger(size)) return json({ error: "file_metadata_required" }, 400);
  if (size > FILE_BOX_MAX_BYTES) return json({ error: "file_too_large" }, 413);
  const id = crypto.randomUUID();
  const name = safeFileName(fileName);
  const objectPath = `supabase/files/users/${user.uid}/file-box/${id}-${name}`;
  const { adminSetDoc } = await admin();
  await adminSetDoc(`fileBoxUploads/${id}`, {
    id, uid: user.uid, title, fileName: name, contentType, size, objectPath,
    uploadPending: true, createdAt: new Date().toISOString(),
  } as unknown as Record<string, Json>, false);
  return json({ ok: true, id });
}

function storageContentType(contentType: string, isAllowed: (type: string) => boolean): string {
  const clean = contentType.split(";")[0].trim().toLowerCase();
  return /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(clean) && isAllowed(clean) ? clean : "application/octet-stream";
}

export async function receiveUpload(user: VerifiedUser, id: string, request: Request): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) return json({ error: "invalid_file_upload_id" }, 400);
  const { adminGetDoc } = await admin();
  const pending = await adminGetDoc(`fileBoxUploads/${id}`);
  if (!pending || String(pending.uid ?? "") !== user.uid) return json({ error: "file_upload_not_found" }, 404);
  if (pending.uploadPending !== true) return json({ error: "file_upload_already_finalized" }, 409);
  const objectPath = String(pending.objectPath ?? "");
  if (!objectPath.startsWith(`supabase/files/users/${user.uid}/`)) {
    // Ticket was issued by the legacy service; it must be restarted here.
    return json({ error: "file_upload_restart_required" }, 409);
  }
  const sha1 = String(request.headers.get("x-bq-content-sha1") ?? "").toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(sha1)) return json({ error: "file_upload_checksum_required" }, 400);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength <= 0 || bytes.byteLength > FILE_BOX_MAX_BYTES || bytes.byteLength !== Number(pending.size)) {
    return json({ error: "file_upload_size_mismatch" }, 400);
  }
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", bytes)))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  if (digest !== sha1) return json({ error: "file_upload_checksum_mismatch" }, 400);
  const storage = await import("@/lib/storage-upload.server");
  const bucketPath = objectPath.replace(/^supabase\/files\//, "");
  const type = storageContentType(String(pending.contentType ?? ""), storage.isAllowedMimeType);
  const existing = await storage.objectExists(objectPath).catch(() => ({ exists: false, sizeBytes: 0 }));
  if (!existing.exists) await storage.uploadPrivateObject("files", bucketPath, bytes, type);
  return json({ ok: true, id, size: bytes.byteLength });
}

async function chargeUpload(user: VerifiedUser, uploadId: string): Promise<number> {
  const { adminGetDoc, adminSetDoc } = await admin();
  const receiptPath = `fileBoxUploadCharges/${user.uid}_${uploadId}`;
  const receipt = await adminGetDoc(receiptPath);
  if (receipt?.status === "charged") return Number(receipt.creditsCharged ?? 0);
  const control = await adminGetDoc("adminAdvancedOptions/capability_chat_background_upload").catch(() => null);
  if (control?.enabled === false || control?.killSwitch === true) {
    throw Object.assign(new Error("File uploads are turned off right now."), { httpStatus: 503 });
  }
  const { featurePrice } = await import("@/lib/feature-pricing.server");
  const price = await featurePrice("chat_background_upload");
  const { spendCredits, ADMIN_CREDITS } = await import("@/lib/credits.server");
  let charged = 0;
  if (price > 0) {
    try {
      // requestId makes this idempotent: a retried finalize never charges twice.
      const after = await spendCredits({
        uid: user.uid, feature: "file_box_upload", credits: price, type: "usage",
        requestId: `filebox_${uploadId}`, note: "File Box upload",
      });
      charged = after.total >= ADMIN_CREDITS ? 0 : price;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/not enough credits|insufficient/i.test(message)) {
        throw Object.assign(new Error("Insufficient credits to upload this file."), { httpStatus: 402 });
      }
      throw error;
    }
  }
  await adminSetDoc(receiptPath, {
    uid: user.uid, uploadId, status: "charged", creditsCharged: charged, chargedAt: new Date().toISOString(),
  } as unknown as Record<string, Json>);
  return charged;
}

export async function finalizeUpload(user: VerifiedUser, body: Record<string, unknown>): Promise<Response> {
  const id = String(body.id ?? "").trim();
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) return json({ error: "invalid_file_upload_id" }, 400);
  const { adminGetDoc, adminSetDoc, adminAtomicDocuments } = await admin();
  const pending = await adminGetDoc(`fileBoxUploads/${id}`);
  if (!pending || String(pending.uid ?? "") !== user.uid) return json({ error: "file_upload_not_found" }, 404);
  const box = (await adminGetDoc(`fileBox/${user.uid}`)) as Record<string, unknown> | null;
  const already = itemsOf(box).find((entry) => String(entry.id ?? "") === id);
  if (already) return json({ ok: true, item: withoutContent(already), count: itemsOf(box).length, alreadyFinalized: true });
  if (pending.uploadPending !== true) return json({ error: "file_upload_already_finalized" }, 409);

  const objectPath = String(pending.objectPath ?? "");
  const storage = await import("@/lib/storage-upload.server");
  const stored = objectPath.startsWith("supabase/")
    ? await storage.objectExists(objectPath).catch(() => ({ exists: false, sizeBytes: 0 }))
    : { exists: false, sizeBytes: 0 };
  if (!stored.exists || (stored.sizeBytes && stored.sizeBytes !== Number(pending.size))) {
    return json({ error: "file_upload_not_complete" }, 409);
  }

  let creditsCharged = 0;
  try {
    creditsCharged = await chargeUpload(user, id);
  } catch (error) {
    const status = Number((error as { httpStatus?: number }).httpStatus ?? 0);
    if (status === 402) {
      await storage.deleteObjects([objectPath]).catch(() => undefined);
      await adminSetDoc(`fileBoxUploads/${id}`, {
        uploadPending: false, rejectedForInsufficientCredits: true, rejectedAt: new Date().toISOString(),
      } as unknown as Record<string, Json>).catch(() => undefined);
      return json({ error: "insufficient_credits", message: "Insufficient credits to upload this file." }, 402);
    }
    if (status) return json({ error: error instanceof Error ? error.message : "upload_failed" }, status);
    throw error;
  }

  const fallback = await defaultRetention();
  const boxPath = `fileBox/${user.uid}`;
  const uploadPath = `fileBoxUploads/${id}`;
  type Outcome = { kind: "already" | "closed" | "saved"; item: Item | null; count: number; evicted: Item[] };
  const none: Record<string, Record<string, Json>> = {};
  const outcome: Outcome = await adminAtomicDocuments<Outcome>([boxPath, uploadPath], (docs) => {
    const doc = docs[boxPath] as Record<string, unknown> | null;
    const ticket = docs[uploadPath] as Record<string, unknown> | null;
    const current = itemsOf(doc);
    const found = current.find((entry) => String(entry.id ?? "") === id);
    if (found) return { patches: none, result: { kind: "already", item: found, count: current.length, evicted: [] } };
    if (!ticket || ticket.uploadPending !== true) {
      return { patches: none, result: { kind: "closed", item: null, count: current.length, evicted: [] } };
    }
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const retentionDays = retentionFor(doc, fallback);
    const expired = current.filter((entry) => !isLive(entry, nowMs));
    const active = current.filter((entry) => isLive(entry, nowMs));
    const item: Item = {
      id, uid: user.uid,
      title: String(ticket.title || ticket.fileName || "Uploaded file"),
      fileName: String(ticket.fileName || "upload"),
      mimeType: String(ticket.contentType || "application/octet-stream"),
      size: Number(ticket.size), objectPath: String(ticket.objectPath), content: "",
      createdAt: now, expiresAt: new Date(nowMs + retentionDays * DAY_MS).toISOString(), retentionDays,
    };
    const retained = retainFileBoxItems([...active, item]);
    const keep = new Set(retained.map((entry) => String(entry.id ?? "")));
    const evicted = [...expired, ...active.filter((entry) => !keep.has(String(entry.id ?? "")))];
    return {
      patches: {
        [boxPath]: { uid: user.uid, items: retained, retentionDays, updatedAt: now } as unknown as Record<string, Json>,
        [uploadPath]: { ...ticket, uploadPending: false, finalizedAt: now } as unknown as Record<string, Json>,
      },
      result: { kind: "saved", item, count: retained.length, evicted },
    };
  });
  if (outcome.kind === "closed") return json({ error: "file_upload_already_finalized" }, 409);
  if (outcome.kind === "already") {
    return json({ ok: true, item: withoutContent(outcome.item as Item), count: outcome.count, alreadyFinalized: true });
  }
  await deleteStoredBytes(outcome.evicted);
  return json({ ok: true, item: withoutContent(outcome.item as Item), count: outcome.count, creditsCharged });
}

// ---------------------------------------------------------------- download

export async function downloadItem(user: VerifiedUser, id: string, idToken: string): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) return json({ error: "invalid_file_id" }, 400);
  const { adminGetDoc } = await admin();
  const doc = (await adminGetDoc(`fileBox/${user.uid}`)) as Record<string, unknown> | null;
  const item = itemsOf(doc).find((entry) => String(entry.id ?? "") === id);
  if (!item) return json({ error: "stored_file_not_found" }, 404);
  if (!isLive(item, Date.now())) return json({ error: "stored_file_expired" }, 410);
  const safeName = String(item.fileName || item.title || "download").replace(/[\r\n"\\]/g, "_").slice(0, 160);
  const headers = (type: string, size: number) => ({
    "content-type": type,
    "content-disposition": `attachment; filename="${safeName}"`,
    "content-length": String(size),
    "cache-control": "private, no-store",
  });
  const objectPath = String(item.objectPath ?? "");
  if (objectPath.startsWith("supabase/")) {
    if (!objectPath.startsWith(`supabase/files/users/${user.uid}/`)) return json({ error: "stored_file_not_found" }, 404);
    const { downloadObject } = await import("@/lib/storage-upload.server");
    const bytes = await downloadObject(objectPath);
    return new Response(bytes, { status: 200, headers: headers(String(item.mimeType || "application/octet-stream"), bytes.byteLength) });
  }
  if (objectPath) {
    // Older file whose bytes are still in the legacy object store.
    const upstream = await fetch(`${LEGACY_BASE}/file-box/download?id=${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(60000),
    });
    const out = new Headers({ "cache-control": "private, no-store" });
    for (const key of ["content-type", "content-disposition", "content-length"]) {
      const value = upstream.headers.get(key);
      if (value) out.set(key, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: out });
  }
  if (typeof item.content !== "string") return json({ error: "stored_file_content_missing" }, 404);
  const bytes = new TextEncoder().encode(item.content);
  return new Response(bytes, { status: 200, headers: headers(String(item.mimeType || "text/plain; charset=utf-8"), bytes.byteLength) });
}

// ---------------------------------------------------------------- settings / text / metadata / delete

export async function saveSettings(user: VerifiedUser, body: Record<string, unknown>): Promise<Response> {
  const retentionDays = Number(body.retentionDays);
  if (!RETENTION_CHOICES.includes(retentionDays)) return json({ error: "invalid_retention_days" }, 400);
  const result = await writeBox(user.uid, (current) => {
    const now = Date.now();
    const all = itemsOf(current);
    const items = all.filter((item) => isLive(item, now)).map((item) => ({
      ...item,
      expiresAt: new Date(Date.parse(String(item.createdAt || new Date().toISOString())) + retentionDays * DAY_MS).toISOString(),
      retentionDays,
    }));
    return {
      patch: { uid: user.uid, items, retentionDays, updatedAt: new Date().toISOString() },
      result: { count: items.length, gone: all.filter((item) => !isLive(item, now)) },
    };
  }) as { count: number; gone: Item[] };
  await deleteStoredBytes(result.gone);
  return json({ ok: true, retentionDays, count: result.count });
}

export async function saveTextItem(user: VerifiedUser, body: Record<string, unknown>): Promise<Response> {
  const title = String(body.title ?? "").trim().slice(0, 180);
  const content = String(body.content ?? "");
  const mimeType = String(body.mimeType || "text/plain").slice(0, 100);
  if (!title || !content.trim()) return json({ error: "file_title_and_content_required" }, 400);
  if (content.length > 25000) return json({ error: "file_content_too_large" }, 413);
  const fallback = await defaultRetention();
  const id = crypto.randomUUID();
  const createdMs = Date.now();
  const result = await writeBox(user.uid, (doc) => {
    const existing = itemsOf(doc);
    const retentionDays = retentionFor(doc, fallback);
    const expired = existing.filter((entry) => !isLive(entry, createdMs));
    const active = existing.filter((entry) => isLive(entry, createdMs));
    const item: Item = {
      id, uid: user.uid, title, mimeType, content,
      createdAt: new Date(createdMs).toISOString(),
      expiresAt: new Date(createdMs + retentionDays * DAY_MS).toISOString(),
      retentionDays, size: content.length,
    };
    const retained = retainFileBoxItems([...active, item]);
    const keep = new Set(retained.map((entry) => String(entry.id ?? "")));
    return {
      patch: { uid: user.uid, items: retained, retentionDays, updatedAt: new Date(createdMs).toISOString() },
      result: { item, count: retained.length, evicted: [...expired, ...active.filter((entry) => !keep.has(String(entry.id ?? "")))] },
    };
  }) as { item: Item; count: number; evicted: Item[] };
  await deleteStoredBytes(result.evicted);
  return json({ ok: true, item: withoutContent(result.item), count: result.count });
}

export async function saveMetadata(user: VerifiedUser, body: Record<string, unknown>): Promise<Response> {
  const id = String(body.id ?? "").trim();
  const title = String(body.title ?? "").trim().slice(0, 180);
  const requestedName = body.fileName == null ? null : String(body.fileName ?? "").trim().slice(0, 160);
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) return json({ error: "invalid_file_id" }, 400);
  if (!title) return json({ error: "file_title_required" }, 400);
  const name = requestedName == null ? null : safeFileName(requestedName, "download");
  const { adminGetDoc } = await admin();
  const doc = await adminGetDoc(`fileBox/${user.uid}`);
  if (!doc || !itemsOf(doc as Record<string, unknown>).some((entry) => String(entry.id ?? "") === id)) {
    return json({ error: "stored_file_not_found" }, 404);
  }
  const updated = await writeBox(user.uid, (current) => {
    const items = itemsOf(current);
    const index = items.findIndex((entry) => String(entry.id ?? "") === id);
    if (index < 0) return { patch: {}, result: null };
    // The stored object key never changes; only the display name does.
    const next: Item = { ...items[index], title, updatedAt: new Date().toISOString(), ...(name !== null ? { fileName: name } : {}) };
    return {
      patch: { uid: user.uid, items: items.map((entry, i) => (i === index ? next : entry)), updatedAt: new Date().toISOString() },
      result: next,
    };
  }) as Item | null;
  if (!updated) return json({ error: "stored_file_not_found" }, 404);
  return json({ ok: true, item: withoutContent(updated) });
}

export async function deleteItem(user: VerifiedUser, id: string): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) return json({ error: "invalid_file_id" }, 400);
  const { adminGetDoc } = await admin();
  const doc = await adminGetDoc(`fileBox/${user.uid}`);
  if (!doc) return json({ error: "stored_file_not_found" }, 404);
  const result = await writeBox(user.uid, (current) => {
    const items = itemsOf(current);
    const removed = items.find((item) => String(item.id ?? "") === id) ?? null;
    if (!removed) return { patch: {}, result: { removed: null, count: items.length } };
    const kept = items.filter((item) => String(item.id ?? "") !== id);
    return { patch: { uid: user.uid, items: kept, updatedAt: new Date().toISOString() }, result: { removed, count: kept.length } };
  }) as { removed: Item | null; count: number };
  if (!result.removed) return json({ ok: true, count: result.count, alreadyDeleted: true });
  await deleteStoredBytes([result.removed]);
  return json({ ok: true, count: result.count });
}
