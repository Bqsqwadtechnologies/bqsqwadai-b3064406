import { priceProviderTokens } from "@/lib/usage-billing.server";

const cases = [
  { label: "short reply", model: "gpt-6-luna", inputTokens: 60, outputTokens: 40, cachedInputTokens: 0 },
  { label: "normal reply", model: "gpt-6-luna", inputTokens: 1500, outputTokens: 400, cachedInputTokens: 0 },
  { label: "long context", model: "gpt-6-luna", inputTokens: 8000, outputTokens: 1200, cachedInputTokens: 2000 },
  { label: "normal reply", model: "gpt-5.6-luna", inputTokens: 1500, outputTokens: 400, cachedInputTokens: 0 },
];

for (const c of cases) {
  const r = await priceProviderTokens({
    model: c.model, provider: "openai", feature: "chat",
    inputTokens: c.inputTokens, outputTokens: c.outputTokens,
    cachedInputTokens: c.cachedInputTokens, customerClass: "free",
  });
  console.log(
    `${c.model} · ${c.label}: ${r.credits} credits ` +
    `(in ${c.inputTokens}, cached ${c.cachedInputTokens}, out ${c.outputTokens}) rule ${r.ruleVersion}`,
  );
}
