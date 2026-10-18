/** Browser-safe shape; these numbers must be supplied by the server's AI SDK. */
type ReportedUsage = {
  inputTokens?: number;
  outputTokens?: number;
  inputTokenDetails?: { cacheReadTokens?: number };
};

export function reportedTurnUsage(result: { totalUsage?: ReportedUsage; usage?: ReportedUsage }) {
  // A tool turn can invoke the model several times. usage describes only the
  // last step; totalUsage includes every step, including cached input.
  const usage = result.totalUsage ?? result.usage;
  return {
    inputTokens: usage?.inputTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
    cachedInputTokens: usage?.inputTokenDetails?.cacheReadTokens ?? 0,
  };
}