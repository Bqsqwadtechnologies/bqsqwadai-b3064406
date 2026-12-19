import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminGetDoc: mocks.get }));
import { Route } from "./app-config";
import { clearAppConfigCache } from "@/lib/app-config-cache.server";
const get = (Route as unknown as { server: { handlers: { GET: () => Promise<Response> } } }).server.handlers.GET;
const upstream = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.clearAllMocks();
  clearAppConfigCache();
  vi.stubGlobal("fetch", upstream);
  mocks.get.mockResolvedValue(null);
  upstream.mockImplementation(async () => Response.json({ chatBackgroundUrl: "https://bqsqwadai.com/background.jpg" }));
});
describe("public uploaded notification logo configuration", () => {
  it("prefers the canonical uploaded logo over a stale legacy logo", async () => {
    mocks.get.mockResolvedValue({ logoUrl: "https://storage.googleapis.com/test/logo.png", notificationLogoUrl: "https://bqsqwadai.com/old.png" });
    expect((await (await get()).json()).logoUrl).toBe("https://storage.googleapis.com/test/logo.png");
    expect(mocks.get).toHaveBeenCalledWith("config/appConfig");
  });
  it("honors explicit reset without resurrecting the legacy logo", async () => {
    mocks.get.mockResolvedValue({ logoUrl: null, notificationLogoUrl: "https://bqsqwadai.com/old.png" });
    expect((await (await get()).json()).logoUrl).toBeNull();
  });
  it("supports legacy configuration only when the canonical field is absent", async () => {
    mocks.get.mockResolvedValue({ notificationLogoUrl: "https://bqsqwadai.com/legacy.png" });
    expect((await (await get()).json()).logoUrl).toBe("https://bqsqwadai.com/legacy.png");
  });
  it.each(["http://bqsqwadai.com/logo.png", "https://untrusted.example/logo.png", "https://bqsqwadai.com.evil.example/logo.png", "not-a-url"])("rejects untrusted logo URL %s", async logoUrl => {
    mocks.get.mockResolvedValue({ logoUrl });
    expect((await (await get()).json()).logoUrl).toBeNull();
  });
  it("retains saved logo when the Worker is unavailable", async () => {
    mocks.get.mockResolvedValue({ logoUrl: "https://bqsqwadai.com/logo.png" });
    upstream.mockRejectedValue(new Error("offline"));
    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ logoUrl: "https://bqsqwadai.com/logo.png", chatBackgroundUrl: null });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("keeps public configuration available on a branding read failure", async () => {
    mocks.get.mockRejectedValue(new Error("read unavailable"));
    const response = await get();
    expect(response.status).toBe(200);
    expect((await response.json()).logoUrl).toBeNull();
  });
});
describe("public app config caching", () => {
  it("reuses a successful answer instead of reading Firestore again", async () => {
    await get();
    await get();
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });
});
