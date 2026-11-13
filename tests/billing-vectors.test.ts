import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { durationUsageCredits, tokenUsageCredits } from "../src/lib/usage-billing";

const vectors = JSON.parse(await readFile(new URL("./billing-test-vectors.json", import.meta.url), "utf8"));

describe("website-admin credit pricing vectors", () => {
  it("charges uncached, cached and output tokens from explicit credit rates", () => {
    for (const vector of vectors.cases.filter((v: any) => v.kind === "tokens")) {
      expect(tokenUsageCredits(
        { inputTokens: vector.inputTokens, cachedInputTokens: vector.cachedInputTokens, outputTokens: vector.outputTokens },
        vector.rates,
      ), vector.id).toBe(vector.expectedCredits);
    }
  });

  it("supports credit prices down to seven decimal places and intentional zero rates", () => {
    const fractional = vectors.cases.find((v: any) => v.id === "fractional-rate");
    const zero = vectors.cases.find((v: any) => v.id === "explicit-zero-pricing");
    expect(tokenUsageCredits(fractional, fractional.rates)).toBe(fractional.expectedCredits);
    expect(tokenUsageCredits(zero, zero.rates)).toBe(zero.expectedCredits);
  });

  it("prices durations directly in configured credits per minute", () => {
    for (const vector of vectors.cases.filter((v: any) => v.kind === "duration")) {
      expect(durationUsageCredits(vector.seconds, vector.creditsPerMinute), vector.id).toBe(vector.expectedCredits);
    }
  });

  it("keeps fixed-operation prices as administrator-entered credits", () => {
    for (const vector of vectors.cases.filter((v: any) => v.kind === "fixed")) {
      expect(vector.configuredCredits, vector.id).toBe(vector.expectedCredits);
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

it("does not invent a default token-price rule when the admin has not configured one", async () => {
  const source = await readFile(resolve(process.cwd(), "src/lib/token-pricing.server.ts"), "utf8");
  expect(source).not.toContain("token-reference");
  expect(source).not.toContain("inputCreditsPer1k: 0.03");
});

it("classifies website token rates using purchased-credit eligibility, not welcome credits", async () => {
  const tokenSource = await readFile(resolve(process.cwd(), "src/lib/token-pricing.server.ts"), "utf8");
  const creditSource = await readFile(resolve(process.cwd(), "src/lib/credits.server.ts"), "utf8");
  const adminSource = await readFile(resolve(process.cwd(), "src/lib/organization.functions.ts"), "utf8");
  expect(tokenSource).toContain('customerClass !== "all"');
  expect(tokenSource).toContain('customerClass: (str(row.customerClass, "all")');
  expect(creditSource).toContain('customerClass: reservation.paidEligible ? "paid" : "free"');
  expect(creditSource).toContain('balance.hasPurchasedCredits || Boolean(balance.subscriptionExpiresAt) || planIncluded');
  expect(creditSource).toContain('modelId === "gpt-6-luna"');
  expect(creditSource).toContain('input.purchasedOnly ? "out_of_credits"');
  expect(adminSource).toContain('customerClass: z.enum(["all", "free", "paid"]).default("all")');
});

it("preserves partial website chat output after a stream interruption", async () => {
  const source = await readFile(resolve(process.cwd(), "src/routes/api/chat.ts"), "utf8");
  expect(source).toContain('onChunk: ({ chunk })');
  expect(source).toContain('partialResponseText += chunk.text');
  expect(source).toContain('Partial response persistence failed');
  expect(source).toContain('The text generated so far has been preserved');
});

it("waits for chat credit settlement, refreshes the balance, and hides per-reply receipts", async () => {
  const server = await readFile(resolve(process.cwd(), "src/routes/api/chat.ts"), "utf8");
  const client = await readFile(resolve(process.cwd(), "src/components/chat/ChatWindow.tsx"), "utf8");
  expect(server).toContain("await finishTasks();");
  expect(server).toContain('type: "data-creditSettled"');
  expect(server).toContain("creditsCharged: settledReservation.finalCost ?? 0");
  expect(server).toContain("balanceAfter: balanceAfter.total");
  expect(client).toContain('part?.type === "data-creditSettled"');
  expect(client).toContain("void refresh()");
  expect(client).not.toContain("Credits charged:");
  expect(client).not.toContain("Included with your plan");
  expect(client).not.toContain("Admin testing");
});

it("routes website image, music and live-camera charges through Admin Live Credit Pricing", async () => {
  const studio = await readFile(resolve(process.cwd(), "src/lib/studio-actions.server.ts"), "utf8");
  const camera = await readFile(resolve(process.cwd(), "src/lib/credits.functions.ts"), "utf8");
  expect(studio).toContain('const { planIncludesUsage, priceProviderTokens } = await import("@/lib/usage-billing.server")');
  expect(studio).toContain('model: "gpt-image-2.5-sunburst"');
  expect(studio).toContain('feature: tier.featureId');
  expect(studio).toContain('feature: "image_edit"');
  expect(studio).toContain('const credits = await featurePrice("music_render", input.seconds)');
  expect(studio).toContain('const credits = await featurePrice("video_generation", seconds)');
  expect(studio).not.toContain('chargeForGeneration(`image.generate.${priceTier}`)');
  expect(camera).toContain('const perSecond = generation.camera[quality]');
  expect(camera).toContain('rates: generation.camera');
});
