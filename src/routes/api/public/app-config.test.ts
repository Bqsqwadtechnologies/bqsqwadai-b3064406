import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminGetDoc: mocks.get }));
import { Route } from "./app-config";
import { clearAppConfigCache } from "@/lib/app-config-cache.server";
const get = (Route as unknown as { server: { handlers: { GET: () => Promise<Response> } } }).server.handlers.GET;
const upstream = vi.fn<typeof fetch>();
type Docs = Record<string, unknown>;
function docs(map: Docs) {
  mocks.get.mockImplementation(async (path: string) => (map[path] ?? null));
}
beforeEach(() => {
  vi.clearAllMocks();
  clearAppConfigCache();
  vi.stubGlobal("fetch", upstream);
  docs({});
});
describe("public uploaded notification logo configuration", () => {
  it("prefers the canonical uploaded logo over a stale legacy logo", async () => {
    docs({ "config/appConfig": { logoUrl: "https://storage.googleapis.com/test/logo.png", notificationLogoUrl: "https://bqsqwadai.com/old.png" } });
    expect((await (await get()).json()).logoUrl).toBe("https://storage.googleapis.com/test/logo.png");
    expect(mocks.get).toHaveBeenCalledWith("config/appConfig");
  });
  it("honors explicit reset without resurrecting the legacy logo", async () => {
    docs({ "config/appConfig": { logoUrl: null, notificationLogoUrl: "https://bqsqwadai.com/old.png" } });
    expect((await (await get()).json()).logoUrl).toBeNull();
  });
  it("supports legacy configuration only when the canonical field is absent", async () => {
    docs({ "config/appConfig": { notificationLogoUrl: "https://bqsqwadai.com/legacy.png" } });
    expect((await (await get()).json()).logoUrl).toBe("https://bqsqwadai.com/legacy.png");
  });
  it.each(["http://bqsqwadai.com/logo.png", "https://untrusted.example/logo.png", "https://bqsqwadai.com.evil.example/logo.png", "not-a-url"])("rejects untrusted logo URL %s", async logoUrl => {
    docs({ "config/appConfig": { logoUrl } });
    expect((await (await get()).json()).logoUrl).toBeNull();
  });
  it("keeps public configuration available on a read failure and does not cache it", async () => {
    mocks.get.mockRejectedValue(new Error("read unavailable"));
    const response = await get();
    expect(response.status).toBe(200);
    expect((await response.json()).logoUrl).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
describe("public app config without the Worker", () => {
  it("never calls the legacy Worker", async () => {
    await get();
    expect(upstream).not.toHaveBeenCalled();
  });
  it("reads the chat background and app settings from publicAppConfig/app", async () => {
    docs({
      "publicAppConfig/app": { chatBackgroundUrl: "/bg.jpg", themeMode: "dark", workspaceOrder: ["CHAT", "NOPE", "VIDEO"] },
      "config/authMedia": { videoUrl: "/api/file/auth.mp4", enabled: true },
    });
    const body = await (await get()).json();
    expect(body.chatBackgroundUrl).toBe("https://bqsqwadai.com/bg.jpg");
    expect(body.authBackgroundVideoUrl).toBe("https://bqsqwadai.com/api/file/auth.mp4");
    expect(body.authBackgroundVideoEnabled).toBe(true);
    expect(body.themeMode).toBe("dark");
    expect(body.workspaceOrder).toEqual(["CHAT", "VIDEO"]);
  });
  it("rejects a non-https background", async () => {
    docs({ "publicAppConfig/app": { chatBackgroundUrl: "http://example.com/bg.jpg" } });
    expect((await (await get()).json()).chatBackgroundUrl).toBeNull();
  });
});
describe("public app config caching", () => {
  it("reuses a successful answer instead of reading the database again", async () => {
    await get();
    const calls = mocks.get.mock.calls.length;
    await get();
    expect(mocks.get.mock.calls.length).toBe(calls);
  });
});
