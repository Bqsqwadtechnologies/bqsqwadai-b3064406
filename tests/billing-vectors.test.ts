import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { usageCredits, type UsageBillingPolicy } from "../src/lib/usage-billing";

const vectors = JSON.parse(await readFile(new URL("./billing-test-vectors.json", import.meta.url), "utf8"));
const policy: UsageBillingPolicy = {
  markupPercent: vectors.defaults.markupPercent,
  feePercent: vectors.defaults.feePercent,
  usdPerCredit: vectors.defaults.usdPerCredit,
  version: 1,
};

function providerCost(v: any): number {
  const uncached = Math.max(0, v.uncachedInputTokens ?? 0);
  const cached = Math.max(0, v.cachedInputTokens ?? 0);
  const output = Math.max(0, v.outputTokens ?? 0);
  return uncached * vectors.defaults.openAiInputUsdPerToken
    + cached * vectors.defaults.openAiCachedInputUsdPerToken
    + output * vectors.defaults.openAiOutputUsdPerToken;
}

describe("shared cross-platform billing vectors", () => {
  it("matches all token vectors to five decimal places, including cached input", () => {
    for (const vector of vectors.cases.filter((v: any) => v.kind === "tokens")) {
      const cost = providerCost(vector);
      expect(usageCredits(cost, policy), vector.id).toBe(vector.expectedCredits);
    }
  });

  it("matches the configured per-minute usage vectors", () => {
    for (const vector of vectors.cases.filter((v: any) => v.kind === "minute")) {
      const cost = vector.providerCostUsd * (60 / 60);
      expect(usageCredits(cost, policy), vector.id).toBe(vector.expectedCredits);
    }
  });
});

it("settles web chat from measured provider usage without a flat per-message fallback", async () => {
  const source = await readFile(resolve(process.cwd(), "src/lib/credits.server.ts"), "utf8");
  const start = source.indexOf("export async function settleChatReservation(");
  const end = source.indexOf("\nexport type ProviderUsageRecord", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const settlement = source.slice(start, end);
  expect(settlement).toContain("priceProviderTokens");
  expect(settlement).toContain("measured?.credits ?? 0");
  expect(settlement).not.toMatch(/measured\?\.credits\s*\?\?\s*[1-9]/);
});
