import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
const auth = vi.hoisted(() => ({ verify: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ verifyIdToken: auth.verify }));
import { Route } from "./files";

type Handler = (input: { request: Request }) => Promise<Response>;
const handlers = (Route as unknown as { server: { handlers: Record<string, Handler> } }).server.handlers;
const upstream = vi.fn<typeof fetch>();
const base = "http://localhost:8080/api/native/files";
const worker = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";
const token = "test-firebase-token-not-a-real-credential";

async function send(method: string, query = "", body?: BodyInit, extra: Record<string, string> = {}) {
  const handler = handlers[method];
  if (!handler) throw new Error("Missing handler");
  return handler({ request: new Request(base + query, {
    method, headers: { Authorization: `Bearer ${token}`, ...extra }, ...(body === undefined ? {} : { body }),
  }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", upstream);
  auth.verify.mockResolvedValue({ uid: "test-user" });
  upstream.mockImplementation(async () => new Response("ok", { headers: { "content-type": "application/json" } }));
});

describe("native File Box existing Worker contract", () => {
  it("rejects missing Firebase authentication without calling the Worker", async () => {
    const handler = handlers.GET;
    if (!handler) throw new Error("Missing GET");
    expect((await handler({ request: new Request(base) })).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("rejects invalid Firebase tokens without calling the Worker", async () => {
    auth.verify.mockRejectedValue(new Error("invalid token"));
    expect((await send("GET")).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("forwards the verified user's token to the existing list endpoint", async () => {
    expect((await send("GET")).status).toBe(200);
    expect(auth.verify).toHaveBeenCalledWith(token);
    expect(upstream.mock.calls[0]?.[0]).toBe(worker + "/file-box");
    const headers = upstream.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe(`Bearer ${token}`);
  });
  it.each([
    ["GET", "?action=download&id=file_123", "/file-box/download?id=file_123"],
    ["DELETE", "?id=file_123", "/file-box?id=file_123"],
    ...["upload-url", "finalize", "metadata", "settings"].map(action => ["POST", `?action=${action}`, `/file-box/${action}`]),
    ["POST", "?action=save", "/file-box"],
  ])("maps %s %s to the canonical endpoint", async (method, query, path) => {
    await send(method, query, method === "POST" ? "{}" : undefined);
    expect(upstream.mock.calls[0]?.[0]).toBe(worker + path);
    expect(upstream.mock.calls[0]?.[1]?.method).toBe(method);
  });
  it.each([
    ["GET", "?action=download&id=../other"],
    ["DELETE", "?id="],
    ["POST", "?action=upload&id=short"],
    ["POST", "?action=unknown"],
  ])("rejects unsupported paths for %s %s", async (method, query) => {
    expect((await send(method, query, method === "POST" ? "{}" : undefined)).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("forwards binary bytes, content type, length and checksum unchanged", async () => {
    const bytes = new Uint8Array([0, 1, 255]);
    await send("POST", "?action=upload&id=file_123", bytes, { "content-type": "image/png", "x-bq-content-sha1": "test-checksum" });
    const init = upstream.mock.calls[0]?.[1];
    expect(upstream.mock.calls[0]?.[0]).toBe(worker + "/file-box/upload?id=file_123");
    expect(new Uint8Array(init?.body as ArrayBuffer)).toEqual(bytes);
    const headers = init?.headers as Headers;
    expect(headers.get("Content-Type")).toBe("image/png");
    expect(headers.get("X-BQ-Content-Length")).toBe("3");
    expect(headers.get("X-BQ-Content-SHA1")).toBe("test-checksum");
  });
  it.each([0, 25 * 1024 * 1024 + 1])("rejects a binary upload of %i bytes", async size => {
    expect((await send("POST", "?action=upload&id=file_123", new Uint8Array(size))).status).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("accepts the existing 25 MB binary boundary", async () => {
    expect((await send("POST", "?action=upload&id=file_123", new Uint8Array(25 * 1024 * 1024))).status).toBe(200);
    expect(upstream).toHaveBeenCalledOnce();
  });
  it("rejects metadata above 64 KB", async () => {
    expect((await send("POST", "?action=metadata", "x".repeat(64 * 1024 + 1))).status).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("accepts metadata at 64 KB", async () => {
    expect((await send("POST", "?action=metadata", "x".repeat(64 * 1024))).status).toBe(200);
  });
  it("preserves download bytes, status and disposition while disabling caching", async () => {
    upstream.mockResolvedValue(new Response(new Uint8Array([4, 5]), { status: 206, headers: {
      "content-type": "application/octet-stream", "content-disposition": "attachment; filename=test.bin", "cache-control": "public",
    } }));
    const response = await send("GET", "?action=download&id=file_123");
    expect(response.status).toBe(206);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([4, 5]));
    expect(response.headers.get("content-disposition")).toBe("attachment; filename=test.bin");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("preserves upstream error status and message", async () => {
    upstream.mockResolvedValue(Response.json({ error: "File not found" }, { status: 404 }));
    const response = await send("GET", "?action=download&id=file_123");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "File not found" });
  });
});