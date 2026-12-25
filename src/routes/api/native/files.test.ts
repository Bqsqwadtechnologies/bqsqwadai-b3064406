import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));

const db = vi.hoisted(() => ({ docs: new Map<string, Record<string, unknown>>() }));
const auth = vi.hoisted(() => ({ verify: vi.fn() }));
const store = vi.hoisted(() => ({ objects: new Map<string, Uint8Array>(), upload: vi.fn(), del: vi.fn() }));
const credits = vi.hoisted(() => ({ spend: vi.fn(), price: vi.fn() }));

vi.mock("@/lib/firebase-admin.server", () => {
  const clone = <T,>(v: T): T => (v == null ? v : JSON.parse(JSON.stringify(v)));
  return {
    verifyIdToken: auth.verify,
    adminGetDoc: async (path: string) => clone(db.docs.get(path) ?? null),
    adminSetDoc: async (path: string, data: Record<string, unknown>, merge = true) => {
      db.docs.set(path, merge ? { ...(db.docs.get(path) ?? {}), ...clone(data) } : clone(data));
    },
    adminUpdateAtomic: async (path: string, fn: (doc: unknown) => { patch: Record<string, unknown>; result: unknown }) => {
      const { patch, result } = fn(clone(db.docs.get(path) ?? null));
      db.docs.set(path, { ...(db.docs.get(path) ?? {}), ...clone(patch) });
      return result;
    },
    adminAtomicDocuments: async (paths: string[], fn: (docs: Record<string, unknown>) => { patches: Record<string, Record<string, unknown>>; result: unknown }) => {
      const { patches, result } = fn(Object.fromEntries(paths.map((p) => [p, clone(db.docs.get(p) ?? null)])));
      for (const [p, patch] of Object.entries(patches)) db.docs.set(p, { ...(db.docs.get(p) ?? {}), ...clone(patch) });
      return result;
    },
  };
});
vi.mock("@/lib/storage-upload.server", () => ({
  isAllowedMimeType: (t: string) => /^(image|text)\//.test(t) || t === "application/octet-stream",
  uploadPrivateObject: async (bucket: string, path: string, bytes: Uint8Array, type: string) => {
    store.upload(bucket, path, type);
    store.objects.set(`supabase/${bucket}/${path}`, bytes);
  },
  objectExists: async (path: string) => ({ exists: store.objects.has(path), sizeBytes: store.objects.get(path)?.byteLength ?? 0 }),
  downloadObject: async (path: string) => store.objects.get(path)!.slice().buffer,
  deleteObjects: async (paths: string[]) => { store.del(paths); for (const p of paths) store.objects.delete(p); },
}));
vi.mock("@/lib/credits.server", () => ({ spendCredits: credits.spend, ADMIN_CREDITS: 999_999_999 }));
vi.mock("@/lib/feature-pricing.server", () => ({ featurePrice: credits.price }));

import { Route } from "./files";

type Handler = (input: { request: Request }) => Promise<Response>;
const handlers = (Route as unknown as { server: { handlers: Record<string, Handler> } }).server.handlers;
const upstream = vi.fn<typeof fetch>();
const base = "http://localhost:8080/api/native/files";
const token = "test-firebase-token-not-a-real-credential";

async function send(method: string, query = "", body?: BodyInit, extra: Record<string, string> = {}) {
  return handlers[method]!({ request: new Request(base + query, {
    method, headers: { Authorization: `Bearer ${token}`, ...extra }, ...(body === undefined ? {} : { body }),
  }) });
}
const sha1 = async (bytes: Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", bytes))).map((b) => b.toString(16).padStart(2, "0")).join("");

async function uploadFile(bytes: Uint8Array<ArrayBuffer> = new Uint8Array([1, 2, 3]), contentType = "image/png") {
  const ticket = await (await send("POST", "?action=upload-url", JSON.stringify({ title: "Pic", fileName: "my_pic.png", contentType, size: bytes.byteLength }))).json();
  const put = await send("POST", `?action=upload&id=${ticket.id}`, bytes, { "x-bq-content-sha1": await sha1(bytes) });
  const fin = await send("POST", "?action=finalize", JSON.stringify({ id: ticket.id }));
  return { ticket, put, fin, body: await fin.json() };
}

beforeEach(() => {
  vi.clearAllMocks();
  db.docs.clear();
  store.objects.clear();
  vi.stubGlobal("fetch", upstream);
  auth.verify.mockResolvedValue({ uid: "testuser" });
  credits.price.mockResolvedValue(0.5);
  credits.spend.mockResolvedValue({ total: 10 });
  upstream.mockImplementation(async () => new Response("legacy-bytes", { headers: { "content-type": "image/png" } }));
});

describe("native File Box on the website backend", () => {
  it("rejects missing or invalid sign-in", async () => {
    expect((await handlers.GET!({ request: new Request(base) })).status).toBe(401);
    auth.verify.mockRejectedValue(new Error("invalid token"));
    expect((await send("GET")).status).toBe(401);
  });
  it("lists an empty box without calling the Worker", async () => {
    const res = await send("GET");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], retentionDays: 30, count: 0 });
    expect(upstream).not.toHaveBeenCalled();
  });
  it("uploads, charges once and lists a file", async () => {
    const { put, fin, body } = await uploadFile();
    expect(put.status).toBe(200);
    expect(fin.status).toBe(200);
    expect(body.item.objectPath).toMatch(/^supabase\/files\/users\/testuser\/file-box\/[0-9a-f-]+-my-pic\.png$/);
    expect(body.creditsCharged).toBe(0.5);
    expect(credits.spend).toHaveBeenCalledTimes(1);
    expect(credits.spend.mock.calls[0][0]).toMatchObject({ uid: "testuser", credits: 0.5, feature: "file_box_upload" });
    const again = await send("POST", "?action=finalize", JSON.stringify({ id: body.item.id }));
    expect((await again.json()).alreadyFinalized).toBe(true);
    expect(credits.spend).toHaveBeenCalledTimes(1);
    const list = await (await send("GET")).json();
    expect(list.count).toBe(1);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("rejects a wrong checksum and a size mismatch", async () => {
    const ticket = await (await send("POST", "?action=upload-url", JSON.stringify({ title: "a", fileName: "a.txt", size: 3 }))).json();
    expect((await send("POST", `?action=upload&id=${ticket.id}`, new Uint8Array([1, 2, 3]), { "x-bq-content-sha1": "0".repeat(40) })).status).toBe(400);
    expect((await send("POST", `?action=upload&id=${ticket.id}`, new Uint8Array([1, 2]), { "x-bq-content-sha1": await sha1(new Uint8Array([1, 2])) })).status).toBe(400);
    expect(store.objects.size).toBe(0);
  });
  it("does not finalize before the bytes arrive", async () => {
    const ticket = await (await send("POST", "?action=upload-url", JSON.stringify({ title: "a", fileName: "a.txt", size: 3 }))).json();
    expect((await send("POST", "?action=finalize", JSON.stringify({ id: ticket.id }))).status).toBe(409);
    expect(credits.spend).not.toHaveBeenCalled();
  });
  it("refuses another user's upload ticket", async () => {
    const ticket = await (await send("POST", "?action=upload-url", JSON.stringify({ title: "a", fileName: "a.txt", size: 3 }))).json();
    auth.verify.mockResolvedValue({ uid: "intruder" });
    expect((await send("POST", "?action=finalize", JSON.stringify({ id: ticket.id }))).status).toBe(404);
  });
  it("returns 402 and removes the bytes when credits run out", async () => {
    credits.spend.mockRejectedValue(new Error("Not enough credits. This operation costs 0.5 credits"));
    const { fin } = await uploadFile();
    expect(fin.status).toBe(402);
    expect(store.objects.size).toBe(0);
  });
  it("stores unknown file types safely as octet-stream", async () => {
    await uploadFile(new Uint8Array([9, 9]), "application/x-weird");
    expect(store.upload.mock.calls[0][2]).toBe("application/octet-stream");
  });
  it("keeps only the newest 8 items and deletes evicted bytes", async () => {
    for (let i = 0; i < 9; i++) {
      await uploadFile(new Uint8Array([i + 1]));
      await new Promise((r) => setTimeout(r, 2));
    }
    const list = await (await send("GET")).json();
    expect(list.count).toBe(8);
    expect(store.objects.size).toBe(8);
  });
  it("downloads a new file from website storage", async () => {
    const { body } = await uploadFile(new Uint8Array([7, 8, 9]));
    const res = await send("GET", `?action=download&id=${body.item.id}`);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([7, 8, 9]));
    expect(res.headers.get("content-disposition")).toContain("my-pic.png");
  });
  it("still serves an older file kept in the legacy store", async () => {
    db.docs.set("fileBox/testuser", { items: [{ id: "old1", fileName: "o.png", objectPath: "file-box/testuser/old1-o.png", createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86_400_000).toISOString() }] });
    const res = await send("GET", "?action=download&id=old1");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("legacy-bytes");
    expect(String(upstream.mock.calls[0][0])).toContain("/file-box/download?id=old1");
  });
  it("saves text, renames, changes retention and deletes", async () => {
    const saved = await (await send("POST", "?action=save", JSON.stringify({ title: "Note", content: "hello" }))).json();
    expect(saved.ok).toBe(true);
    expect(saved.item.content).toBeUndefined();
    const text = await send("GET", `?action=download&id=${saved.item.id}`);
    expect(await text.text()).toBe("hello");
    const renamed = await (await send("POST", "?action=metadata", JSON.stringify({ id: saved.item.id, title: "Renamed" }))).json();
    expect(renamed.item.title).toBe("Renamed");
    const settings = await (await send("POST", "?action=settings", JSON.stringify({ retentionDays: 7 }))).json();
    expect(settings).toMatchObject({ ok: true, retentionDays: 7, count: 1 });
    expect((await send("POST", "?action=settings", JSON.stringify({ retentionDays: 5 }))).status).toBe(400);
    expect((await (await send("DELETE", `?id=${saved.item.id}`)).json()).count).toBe(0);
    expect((await (await send("DELETE", `?id=${saved.item.id}`)).json()).alreadyDeleted).toBe(true);
  });
  it("never wipes the box on a no-op delete", async () => {
    await send("POST", "?action=save", JSON.stringify({ title: "Keep", content: "x" }));
    await send("DELETE", "?id=missing-id");
    expect((await (await send("GET")).json()).count).toBe(1);
  });
  it.each([
    ["GET", "?action=download&id=../other"],
    ["DELETE", "?id="],
    ["POST", "?action=upload&id=short"],
    ["POST", "?action=unknown"],
  ])("rejects unsupported requests for %s %s", async (method, query) => {
    expect((await send(method, query, method === "POST" ? "{}" : undefined)).status).toBe(400);
  });
  it("rejects files over 25 MB at ticket time", async () => {
    expect((await send("POST", "?action=upload-url", JSON.stringify({ title: "a", fileName: "a", size: 25 * 1024 * 1024 + 1 }))).status).toBe(413);
  });
});
