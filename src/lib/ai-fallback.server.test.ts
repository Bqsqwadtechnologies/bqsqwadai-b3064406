import { describe, expect, it, vi } from "vitest";
import { withFallback } from "./ai-fallback.server";

describe("request-scoped AI fallback", () => {
  it("sticks to the fallback for later steps in the same request after primary failure", async () => {
    const primary = {
      provider: "openai",
      modelId: "gpt-6-luna",
      doGenerate: vi.fn().mockRejectedValue(new Error("provider busy")),
      doStream: vi.fn(),
    };
    const fallback = {
      provider: "google-gemini",
      modelId: "gemini-3.6-flash",
      doGenerate: vi.fn().mockResolvedValue({ text: "fallback reply" }),
      doStream: vi.fn(),
    };
    const onFallback = vi.fn();
    const model = withFallback(primary as never, [fallback as never], onFallback) as any;

    await expect(model.doGenerate({})).resolves.toEqual({ text: "fallback reply" });
    await expect(model.doGenerate({})).resolves.toEqual({ text: "fallback reply" });

    expect(primary.doGenerate).toHaveBeenCalledTimes(1);
    expect(fallback.doGenerate).toHaveBeenCalledTimes(2);
    expect(onFallback).toHaveBeenCalledTimes(1);
  });

  it("does not switch providers after OpenAI has already produced a response", async () => {
    const primary = {
      provider: "openai",
      modelId: "gpt-6-luna",
      doGenerate: vi.fn()
        .mockResolvedValueOnce({ text: "primary reply" })
        .mockRejectedValueOnce(new Error("later step failed")),
      doStream: vi.fn(),
    };
    const fallback = {
      provider: "google-gemini",
      modelId: "gemini-3.6-flash",
      doGenerate: vi.fn().mockResolvedValue({ text: "must not mix providers" }),
      doStream: vi.fn(),
    };
    const model = withFallback(primary as never, [fallback as never]) as any;

    await expect(model.doGenerate({})).resolves.toEqual({ text: "primary reply" });
    await expect(model.doGenerate({})).rejects.toThrow("later step failed");
    expect(fallback.doGenerate).not.toHaveBeenCalled();
  });

  it("does not retry another provider when the request was aborted", async () => {
    const abort = Object.assign(new Error("stopped"), { name: "AbortError" });
    const primary = {
      provider: "openai",
      modelId: "gpt-6-luna",
      doGenerate: vi.fn().mockRejectedValue(abort),
      doStream: vi.fn(),
    };
    const fallback = {
      provider: "google-gemini",
      modelId: "gemini-3.6-flash",
      doGenerate: vi.fn().mockResolvedValue({ text: "should not run" }),
      doStream: vi.fn(),
    };
    const model = withFallback(primary as never, [fallback as never]) as any;

    await expect(model.doGenerate({})).rejects.toMatchObject({ name: "AbortError" });
    expect(fallback.doGenerate).not.toHaveBeenCalled();
  });
});
