/**
 * AI provider health registry — server only, in-memory.
 *
 * One place records what actually happened on every model call so the router
 * can stop sending work to a provider that is quota-exhausted, unauthenticated
 * or plainly broken, and can let it back into rotation automatically once its
 * cooldown expires. Nothing here is user facing: the admin diagnostics read the
 * snapshot, and users only ever see neutral wording.
 */
export type ProviderId = "lovable-gateway" | "google-gemini" | "openai";

export type HealthState =
  | "healthy"
  | "degraded"
  | "rate_limited"
  | "unavailable"
  | "authentication_error";

type Stats = {
  state: HealthState;
  /** Epoch ms until which the provider is skipped. */
  cooldownUntil: number;
  successes: number;
  failures: number;
  consecutiveFailures: number;
  latencyMsTotal: number;
  latencySamples: number;
  lastFailureAt?: number;
  lastFailureKind?: string;
  lastSuccessAt?: number;
};

const COOLDOWNS: Record<Exclude<HealthState, "healthy" | "degraded">, number> = {
  rate_limited: 10 * 60_000,
  unavailable: 60_000,
  authentication_error: 30 * 60_000,
};

const registry = new Map<ProviderId, Stats>();

function stats(provider: ProviderId): Stats {
  let entry = registry.get(provider);
  if (!entry) {
    entry = {
      state: "healthy",
      cooldownUntil: 0,
      successes: 0,
      failures: 0,
      consecutiveFailures: 0,
      latencyMsTotal: 0,
      latencySamples: 0,
    };
    registry.set(provider, entry);
  }
  return entry;
}

/** True when the provider may be used right now (cooldown expired = recovered). */
export function providerAvailable(provider: ProviderId): boolean {
  const entry = stats(provider);
  if (entry.cooldownUntil > Date.now()) return false;
  if (entry.cooldownUntil !== 0) {
    // Cooldown elapsed: automatic recovery, no restart needed.
    entry.cooldownUntil = 0;
    entry.state = "degraded";
    entry.consecutiveFailures = 0;
  }
  return true;
}

export function recordSuccess(provider: ProviderId, latencyMs: number): void {
  const entry = stats(provider);
  entry.state = "healthy";
  entry.cooldownUntil = 0;
  entry.successes += 1;
  entry.consecutiveFailures = 0;
  entry.lastSuccessAt = Date.now();
  if (latencyMs > 0) {
    entry.latencyMsTotal += latencyMs;
    entry.latencySamples += 1;
  }
}

export type FailureKind =
  | "rate-limit"
  | "timeout"
  | "auth"
  | "bad-request"
  | "server"
  | "network"
  | "unknown";

export function recordFailure(provider: ProviderId, kind: FailureKind): void {
  const entry = stats(provider);
  entry.failures += 1;
  entry.consecutiveFailures += 1;
  entry.lastFailureAt = Date.now();
  entry.lastFailureKind = kind;

  const state: HealthState =
    kind === "rate-limit"
      ? "rate_limited"
      : kind === "auth"
        ? "authentication_error"
        : kind === "bad-request"
          ? entry.consecutiveFailures >= 2
            ? "unavailable"
            : "degraded"
          : entry.consecutiveFailures >= 2
            ? "unavailable"
            : "degraded";

  entry.state = state;
  if (state === "rate_limited" || state === "unavailable" || state === "authentication_error") {
    entry.cooldownUntil = Date.now() + COOLDOWNS[state];
  }
}

export type ProviderHealthSnapshot = {
  provider: ProviderId;
  configured: boolean;
  state: HealthState;
  averageLatencyMs: number | null;
  successes: number;
  failures: number;
  successRate: number | null;
  rateLimited: boolean;
  cooldownSecondsRemaining: number;
  lastFailureAt: string | null;
  lastFailureKind: string | null;
  lastSuccessAt: string | null;
};

export function healthSnapshot(
  configured: Record<ProviderId, boolean>,
): ProviderHealthSnapshot[] {
  const ids: ProviderId[] = ["lovable-gateway", "google-gemini", "openai"];
  return ids.map((provider) => {
    const entry = stats(provider);
    const total = entry.successes + entry.failures;
    const remaining = Math.max(0, entry.cooldownUntil - Date.now());
    return {
      provider,
      configured: configured[provider] === true,
      state: entry.state,
      averageLatencyMs:
        entry.latencySamples > 0 ? Math.round(entry.latencyMsTotal / entry.latencySamples) : null,
      successes: entry.successes,
      failures: entry.failures,
      successRate: total > 0 ? Math.round((entry.successes / total) * 100) : null,
      rateLimited: entry.state === "rate_limited" && remaining > 0,
      cooldownSecondsRemaining: Math.ceil(remaining / 1000),
      lastFailureAt: entry.lastFailureAt ? new Date(entry.lastFailureAt).toISOString() : null,
      lastFailureKind: entry.lastFailureKind ?? null,
      lastSuccessAt: entry.lastSuccessAt ? new Date(entry.lastSuccessAt).toISOString() : null,
    };
  });
}

/** Shared error classifier so health states and user wording never disagree. */
export function classifyFailure(raw: string): { kind: FailureKind; retryAfterSeconds?: number } {
  const lower = raw.toLowerCase();
  const retryMatch = /retry in ([\d.]+)\s*s/.exec(lower);
  const retryAfterSeconds = retryMatch ? Math.ceil(Number(retryMatch[1])) : undefined;
  if (/\b429\b|rate limit|too many requests|quota|resource_exhausted/.test(lower))
    return { kind: "rate-limit", ...(retryAfterSeconds ? { retryAfterSeconds } : {}) };
  if (/\b40[18]\b|timed? ?out|deadline/.test(lower) && /timeout|timed out|deadline/.test(lower))
    return { kind: "timeout" };
  if (/\b401\b|\b403\b|unauthori|invalid api key|permission denied|api key not valid/.test(lower))
    return { kind: "auth" };
  if (/\b400\b|bad request|invalid argument|unsupported|malformed/.test(lower))
    return { kind: "bad-request" };
  if (/\b5\d\d\b|internal|unavailable|overloaded/.test(lower)) return { kind: "server" };
  if (/fetch failed|network|econn|socket|aborted/.test(lower)) return { kind: "network" };
  return { kind: "unknown" };
}
