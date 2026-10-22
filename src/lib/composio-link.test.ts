import { describe, expect, it } from "vitest";
import { extractComposioRedirect, validateComposioRedirect } from "./composio-link";

describe("extractComposioRedirect", () => {
  it("reads camelCase redirectUrl", () => {
    expect(extractComposioRedirect({ redirectUrl: "https://connect.composio.dev/link/a" })).toBe("https://connect.composio.dev/link/a");
  });
  it("reads Composio v3.1 snake_case redirect_url", () => {
    expect(extractComposioRedirect({ redirect_url: "https://connect.composio.dev/link/lk_1" })).toBe("https://connect.composio.dev/link/lk_1");
  });
  it("reads nested data.redirect_url", () => {
    expect(extractComposioRedirect({ data: { redirect_url: "https://app.composio.dev/link/x" } })).toBe("https://app.composio.dev/link/x");
  });
  it("returns null when no link is present", () => {
    expect(extractComposioRedirect({ error: "x" })).toBeNull();
  });
});

describe("validateComposioRedirect", () => {
  it.each(["https://connect.composio.dev/link/lk_123", "https://app.composio.dev/link/abc"])("accepts %s", (u) => {
    expect(validateComposioRedirect(u).ok).toBe(true);
  });
  it.each([
    "http://connect.composio.dev/link/a",
    "https://connect.composio.dev.evil.com/link/a",
    "https://evil.com/link/a",
    "https://connect.composio.dev:8443/link/a",
    "https://user:pw@connect.composio.dev/link/a",
    "https://connect.composio.dev/other/a",
    "https://backend.composio.dev/link/a",
  ])("rejects %s", (u) => {
    expect(validateComposioRedirect(u)).toEqual({ ok: false, reason: "untrusted" });
  });
  it("rejects malformed URLs as invalid", () => {
    expect(validateComposioRedirect("not a url")).toEqual({ ok: false, reason: "invalid" });
  });
});
