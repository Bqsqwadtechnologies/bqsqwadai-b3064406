/**
 * Plain-language errors for BQ-Codron on the website and the app. Internal
 * details (stack traces, HTTP bodies, vendor names, tokens, JSON) are never
 * shown to people; messages we wrote for users pass through unchanged.
 */
const TECHNICAL =
  /(\bat\s+\S+\s+\(|\n\s+at\s|stack|TypeError|ReferenceError|SyntaxError|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|socket hang up|Firestore|firestore|googleapis|daytona|supabase|undefined is not|cannot read propert|unexpected token|JSON\.parse|\{"|<html|<!doctype|status code|\(\d{3}\)|HTTP \d{3}|Bearer\s)/i;

export function friendlyCodronMessage(
  raw: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const text = (raw instanceof Error ? raw.message : typeof raw === "string" ? raw : "").trim();
  if (!text) return fallback;
  const t = text.replace(/Bearer\s+\S+/g, "").trim();
  if (
    /sign ?in|id token|auth\/|unauthori[sz]ed|token (expired|invalid)/i.test(t) &&
    !/build/i.test(t)
  )
    return "Your session has ended. Please sign in again.";
  if (
    /insufficient|not enough credits|out of credits|need at least .* credits|credit/i.test(t) &&
    /credit/i.test(t) &&
    t.length < 240
  )
    return t;
  if (/rate.?limit|too many requests|\b429\b/i.test(t))
    return "BQ-Codron is busy right now. Please wait a moment and try again.";
  if (/timed? ?out|timeout|deadline/i.test(t))
    return "That took too long to finish. Please try again.";
  if (
    /not configured|unavailable|SandboxUnavailable/i.test(t) &&
    t.length < 200 &&
    !TECHNICAL.test(t)
  )
    return t;
  if (/not configured|SandboxUnavailable/i.test(t))
    return "BQ-Codron workspaces are being set up. Please check back soon.";
  if (/workspace not found|not found/i.test(t) && t.length < 160 && !TECHNICAL.test(t)) return t;
  // Build output from the user's own project is useful in a coding workspace: keep it, trimmed.
  if (/^The production build failed/.test(t)) return t.slice(0, 900);
  if (TECHNICAL.test(t) || t.length > 280) return fallback;
  return t;
}

/** HTTP status that matches a friendly message, for the app's native API. */
export function statusForCodronMessage(message: string): number {
  if (/sign in again|sign in required|session has ended/i.test(message)) return 401;
  if (/credit/i.test(message)) return 402;
  if (/not found/i.test(message)) return 404;
  if (/doesn't allow that|only the owner can|need to be an owner/i.test(message)) return 403;
  if (/busy right now/i.test(message)) return 429;
  return 400;
}
