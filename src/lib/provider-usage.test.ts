import { describe, expect, it } from "vitest";
import { reportedTurnUsage } from "./provider-usage";

describe("reported complete-turn usage", () => {
  it("bills all tool steps instead of just the last one", () => {
    expect(reportedTurnUsage({ totalUsage: { inputTokens: 1200, outputTokens: 350 }, usage: { inputTokens: 200, outputTokens: 50 } })).toEqual({ inputTokens: 1200, outputTokens: 350, cachedInputTokens: 0 });
  });
  it("passes provider-reported cached input to the cached rate", () => {
    expect(reportedTurnUsage({ totalUsage: { inputTokens: 1200, outputTokens: 350, inputTokenDetails: { cacheReadTokens: 1000 } } }).cachedInputTokens).toBe(1000);
  });
  it("accepts a single-step provider report without inventing usage", () => {
    expect(reportedTurnUsage({ usage: { inputTokens: 20, outputTokens: 10 } })).toEqual({ inputTokens: 20, outputTokens: 10, cachedInputTokens: 0 });
    expect(reportedTurnUsage({})).toEqual({ inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 });
  });
});