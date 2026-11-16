import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadPrivateObject } from "./storage-upload.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("private Lovable Cloud media storage", () => {
  it("uploads to the selected private bucket using server-only credentials", async () => {
    vi.stubEnv("SUPABASE_URL", "https://storage-test.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "server-only-test-key");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ Key: "stored" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await uploadPrivateObject(
      "photo",
      "users/firebase-user-1/images/generation-1/image.png",
      new Uint8Array([1, 2, 3]),
      "image/png",
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/storage/v1/object/photo/users/firebase-user-1/images/generation-1/image.png");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("x-upsert")).toBe("false");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer server-only-test-key");
  });

  it("rejects unapproved buckets and invalid content types before network access", async () => {
    vi.stubEnv("SUPABASE_URL", "https://storage-test.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "server-only-test-key");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadPrivateObject(
      "generations",
      "users/firebase-user-1/images/generation-1/image.png",
      new Uint8Array([1]),
      "image/png",
    )).rejects.toThrow("Storage bucket is not approved");

    await expect(uploadPrivateObject(
      "photo",
      "users/firebase-user-1/images/generation-1/image.png",
      new Uint8Array([1]),
      "not-a-mime",
    )).rejects.toThrow("Invalid media content type");

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
