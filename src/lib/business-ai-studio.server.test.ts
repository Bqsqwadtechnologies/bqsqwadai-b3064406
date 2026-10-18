import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/firebase-admin.server", () => ({
  adminGetDoc: mocks.get, adminSetDoc: vi.fn(), adminDeleteDoc: vi.fn(), adminQuery: vi.fn(),
}));
import { getStudio, studioPrompt } from "./business-ai-studio.server";

beforeEach(() => mocks.get.mockResolvedValue(null));
describe("Business owner reply choices", () => {
  it("keeps an untouched assistant's tone and length automatic", async () => {
    const settings = await getStudio("assistant-1", "owner-1");
    expect(settings.replyLength).toBe("auto");
    expect(settings.tone).toBe("");
    expect(studioPrompt(settings)).not.toMatch(/1-3|Tone:/);
  });
  it("preserves the owner's explicitly saved short reply choice", async () => {
    mocks.get.mockResolvedValue({ tone: "professional", replyLength: "short", updatedAt: "2026-10-18" });
    const settings = await getStudio("assistant-1", "owner-1");
    expect(settings.replyLength).toBe("short");
    expect(settings.tone).toBe("professional");
    expect(studioPrompt(settings)).toContain("1-3");
  });
  it("preserves detailed replies and does not reintroduce the short limit", async () => {
    mocks.get.mockResolvedValue({ replyLength: "detailed", updatedAt: "2026-10-18" });
    const settings = await getStudio("assistant-1", "owner-1");
    expect(settings.replyLength).toBe("detailed");
    expect(studioPrompt(settings)).not.toContain("1-3");
  });
});