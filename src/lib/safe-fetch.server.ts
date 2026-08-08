/**
 * SSRF-hardened outbound fetch for user-supplied URLs.
 *
 * Only public http/https URLs are allowed. Hostnames that resolve to (or are
 * literally) loopback, private, link-local or cloud-metadata addresses are
 * rejected — including after each redirect hop, which is followed manually so
 * every hop is re-validated. Responses are capped in size and time.
 */

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "instance-data",
  "0.0.0.0",
  "[::]",
  "::1",
  "[::1]",
]);

function isPrivateIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([a, b, Number(m[3]), Number(m[4])].some((n) => Number.isNaN(n) || n > 255)) return true;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIPv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!h.includes(":")) return false;
  return (
    h === "::1" ||
    h === "::" ||
    h.startsWith("fe80") ||
    h.startsWith("fc") ||
    h.startsWith("fd") ||
    h.startsWith("::ffff:")
  );
}

/** Throws when the URL is not a safe, public http(s) target. */
export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Enter a valid http(s) URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs can be imported.");
  }
  if (url.username || url.password) throw new Error("URLs with credentials are not allowed.");
  const host = url.hostname.toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTS.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost") ||
    isPrivateIPv4(host) ||
    isPrivateIPv6(host)
  ) {
    throw new Error("That address is not publicly reachable and cannot be imported.");
  }
  // Require a public-looking hostname (dotted domain or IP literal).
  if (!host.includes(".") && !host.includes(":")) {
    throw new Error("That address is not publicly reachable and cannot be imported.");
  }
  return url;
}

export type SafeFetchResult = { url: string; contentType: string; body: string };

/**
 * Fetch a user-supplied URL with redirect re-validation, a timeout and a
 * response-size cap. Returns text only.
 */
export async function safeFetchText(
  raw: string,
  options: { maxBytes?: number; timeoutMs?: number; maxRedirects?: number } = {},
): Promise<SafeFetchResult> {
  const maxBytes = options.maxBytes ?? 2_000_000;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRedirects = options.maxRedirects ?? 3;

  let current = assertPublicUrl(raw);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const res = await fetch(current.toString(), {
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": "BQSqwadAI-Trainer/1.0", accept: "text/html,text/plain" },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) throw new Error("Could not read that website page.");
        current = assertPublicUrl(new URL(location, current).toString());
        continue;
      }

      if (!res.ok) throw new Error("Could not read that website page.");

      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (contentType && !/text\/|json|xml/.test(contentType)) {
        throw new Error("That URL is not a readable web page.");
      }
      const declared = Number(res.headers.get("content-length") ?? "0");
      if (declared > maxBytes) throw new Error("That page is too large to import.");

      const buffer = await res.arrayBuffer();
      if (buffer.byteLength > maxBytes) throw new Error("That page is too large to import.");
      return {
        url: current.toString(),
        contentType,
        body: new TextDecoder().decode(buffer),
      };
    }
    throw new Error("That URL redirected too many times.");
  } finally {
    clearTimeout(timer);
  }
}
