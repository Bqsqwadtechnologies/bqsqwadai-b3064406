import { describe, expect, it } from "vitest";
import { canApplyDictationResult } from "@/hooks/use-dictation";

describe("dictation session guard", () => {
  it("applies a result only to the active transcribing session", () => {
    expect(canApplyDictationResult("transcribing", 7, 7)).toBe(true);
  });

  it("rejects a late result after cancel or a newer session", () => {
    expect(canApplyDictationResult("idle", 8, 7)).toBe(false);
    expect(canApplyDictationResult("recording", 8, 7)).toBe(false);
    expect(canApplyDictationResult("transcribing", 8, 7)).toBe(false);
  });
});