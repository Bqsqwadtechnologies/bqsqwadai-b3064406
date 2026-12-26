/**
 * A16: retry with exponential backoff for workspace and preview start-up.
 * Shared by the server (sandbox start, preview links) and mirrored on Android
 * (`core/Retry.kt`). Pure and unit-tested.
 */
export type BackoffOptions = {
  attempts?: number;
  baseMs?: number;
  maxMs?: number;
  /** Return false to stop retrying (for example, out of credits or no access). */
  retryIf?: (error: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
};

/** Delay before retry n (1-based): base * 2^(n-1), capped, with ±20% jitter from `rand`. */
export function backoffDelay(
  attempt: number,
  baseMs = 800,
  maxMs = 8000,
  rand = Math.random,
): number {
  const raw = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  const jitter = raw * 0.2 * (rand() * 2 - 1);
  return Math.max(0, Math.round(raw + jitter));
}

const NO_RETRY =
  /(out of credits|credit limit|not allowed|no access|sign in|permission|not found|could not be found|invalid|choose|unavailable)/i;

/** Errors worth retrying: temporary network or start-up problems, never billing or access. */
export function isRetryable(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (NO_RETRY.test(msg)) return false;
  return true;
}

export async function withBackoff<T>(
  fn: (attempt: number) => Promise<T>,
  opts: BackoffOptions = {},
): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retryIf = opts.retryIf ?? isRetryable;
  let last: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn(i);
    } catch (e) {
      last = e;
      if (i === attempts || !retryIf(e)) break;
      const d = backoffDelay(i, opts.baseMs, opts.maxMs);
      opts.onRetry?.(i, d, e);
      await sleep(d);
    }
  }
  throw last;
}
