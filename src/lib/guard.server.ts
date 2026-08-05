/**
 * Server-side request guards: rate limiting and idempotency.
 *
 * Every AI / billing surface funnels through here so a single caller cannot
 * drain model quota, replay a payment, or brute-force a public endpoint.
 * Counters live in-memory per isolate (fast path) and in Firestore
 * (`rateLimits/{bucket}`) so limits survive isolate recycling.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

type Window = { count: number; resetAt: number };

const local = new Map<string, Window>();

function key(bucket: string, id: string): string {
  return `${bucket}:${id}`.replace(/[^\w:.@-]/g, "_").slice(0, 180);
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

/**
 * Fixed-window limiter. `max` requests per `windowMs` for `id` in `bucket`.
 * Fails OPEN on infrastructure errors so a Firestore hiccup never takes the
 * product down, but the in-memory window still applies.
 */
export async function rateLimit(
  bucket: string,
  id: string,
  max: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const k = key(bucket, id);

  let win = local.get(k);
  if (!win || win.resetAt <= now) {
    win = { count: 0, resetAt: now + windowMs };
    // Rehydrate from Firestore only when this isolate has no live window.
    try {
      const doc = await adminGetDoc(`rateLimits/${k}`);
      const resetAt = Number(doc?.resetAt) || 0;
      if (resetAt > now) win = { count: Math.max(0, Number(doc?.count) || 0), resetAt };
    } catch {
      /* fail open — the in-memory window still guards this isolate */
    }
  }

  win.count += 1;
  local.set(k, win);
  if (local.size > 5000) local.clear();

  // Persist asynchronously; a lost write only loosens the limit slightly.
  void adminSetDoc(`rateLimits/${k}`, { count: win.count, resetAt: win.resetAt }).catch(() => {});

  const allowed = win.count <= max;
  return {
    allowed,
    remaining: Math.max(0, max - win.count),
    retryAfterSeconds: Math.max(1, Math.ceil((win.resetAt - now) / 1000)),
  };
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

/**
 * Claims a one-shot operation key (payment reference, webhook event, job id).
 * Returns false when the key was already claimed, so callers can skip
 * duplicate processing instead of charging or granting twice.
 */
export async function claimOnce(scope: string, id: string, ttlMs = 86_400_000): Promise<boolean> {
  const k = key(scope, id);
  const path = `idempotency/${k}`;
  try {
    const existing = await adminGetDoc(path);
    const at = existing ? Date.parse(String(existing.at ?? "")) : NaN;
    if (existing && Number.isFinite(at) && Date.now() - at < ttlMs) return false;
    await adminSetDoc(path, { at: new Date().toISOString(), scope });
    return true;
  } catch {
    // Fail closed for money-moving operations: better to retry than double charge.
    return false;
  }
}

/**
 * Best-effort caller IP for rate limiting keys and audit trails. Trusts the
 * `X-Forwarded-For` chain from the platform's edge proxy; never sourced from
 * client-supplied body/JSON fields.
 */
export async function callerIp(): Promise<string | null> {
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    return getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    return null;
  }
}
