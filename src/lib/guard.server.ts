/**
 * Server-side request guards: distributed rate limiting and idempotency.
 *
 * All security-sensitive counters use Firestore update-time preconditions so
 * concurrent requests across server instances cannot overwrite one another.
 * These controls fail closed when their authoritative store is unavailable.
 */
import { adminUpdateAtomic } from "@/lib/firebase-admin.server";

function key(bucket: string, id: string): string {
  return `${bucket}:${id}`.replace(/[^\w:.@-]/g, "_").slice(0, 180);
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

/** Atomically count a request in a distributed fixed window. */
export async function rateLimit(
  bucket: string,
  id: string,
  max: number,
  windowMs: number,
): Promise<RateLimitResult> {
  if (!bucket || !id || !Number.isSafeInteger(max) || max < 1 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new Error("Invalid rate-limit configuration.");
  }

  const now = Date.now();
  const path = `rateLimits/${key(bucket, id)}`;
  try {
    return await adminUpdateAtomic(path, (current) => {
      const previousReset = Number(current?.resetAt) || 0;
      const active = previousReset > now;
      const resetAt = active ? previousReset : now + windowMs;
      const count = (active ? Math.max(0, Number(current?.count) || 0) : 0) + 1;
      const result = {
        allowed: count <= max,
        remaining: Math.max(0, max - count),
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      };
      return {
        patch: { count, resetAt, updatedAt: new Date(now).toISOString() },
        result,
      };
    });
  } catch {
    // A local-only fallback would let traffic evade limits by reaching another
    // isolate. Fail closed rather than silently disabling abuse protection.
    throw new Error("Request protection is temporarily unavailable. Please try again.");
  }
}

/** Throws a friendly error when the caller is over the limit. */
export async function enforceRateLimit(
  bucket: string,
  id: string,
  max: number,
  windowMs: number,
): Promise<void> {
  const result = await rateLimit(bucket, id, max, windowMs);
  if (!result.allowed) {
    throw new Error(
      `Too many requests. Please wait ${result.retryAfterSeconds} second(s) and try again.`,
    );
  }
}

/** Atomically claims a one-shot operation key. */
export async function claimOnce(scope: string, id: string, ttlMs = 86_400_000): Promise<boolean> {
  if (!scope || !id || !Number.isSafeInteger(ttlMs) || ttlMs < 1) return false;
  const path = `idempotency/${key(scope, id)}`;
  const now = Date.now();
  try {
    return await adminUpdateAtomic(path, (existing) => {
      const at = Date.parse(String(existing?.at ?? ""));
      if (existing && Number.isFinite(at) && now - at < ttlMs) {
        return { patch: {}, result: false };
      }
      return {
        patch: { at: new Date(now).toISOString(), scope },
        result: true,
      };
    });
  } catch {
    // Fail closed for money-moving operations: retry is safer than duplication.
    return false;
  }
}

/**
 * Best-effort caller IP for rate limiting keys and audit trails. The platform
 * adapter must supply the trusted proxy header; request-body IPs are ignored.
 */
export async function callerIp(): Promise<string | null> {
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    return getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    return null;
  }
}
