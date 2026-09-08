/**
 * Device-bundled app support.
 *
 * In the Android app the screens are packaged on the device, so the page origin
 * is a local one (`https://localhost` / `capacitor://localhost`) instead of
 * bqsqwadai.com. Every screen still talks to the same existing backend: server
 * functions, the chat/voice/transcribe endpoints, Firebase and the Admin Lab.
 *
 * This module rewrites app-relative requests to the production origin when — and
 * only when — the app is running inside the native shell. In a normal browser it
 * does nothing at all, so the website keeps working exactly as before.
 */
const REMOTE_ORIGIN = "https://bqsqwadai.com";

const LOCAL_ORIGINS = new Set([
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  "ionic://localhost",
]);

/** App paths that must be answered by the existing backend, not the device. */
const REMOTE_PREFIXES = ["/_serverFn", "/api/", "/__l5e/"];

export function nativeApiOrigin(): string | null {
  if (typeof window === "undefined") return null;
  return LOCAL_ORIGINS.has(window.location.origin) ? REMOTE_ORIGIN : null;
}

function needsRemote(url: string, origin: string): boolean {
  try {
    const parsed = new URL(url, origin);
    if (parsed.origin !== origin) return false;
    return REMOTE_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix));
  } catch {
    return false;
  }
}

let installed = false;

/**
 * Installs the request rewrite once, on the device only. Safe to call from both
 * the server and the browser: it returns immediately when there is nothing to do.
 */
export function installNativeApiBridge(): void {
  if (installed) return;
  const origin = nativeApiOrigin();
  if (!origin || typeof window.fetch !== "function") return;
  installed = true;

  const original = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const requestUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input instanceof Request
            ? input.url
            : String(input);

    if (!needsRemote(requestUrl, window.location.origin)) {
      return original(input as RequestInfo, init);
    }

    const target = new URL(requestUrl, window.location.origin);
    const remote = `${REMOTE_ORIGIN}${target.pathname}${target.search}`;

    // Keep the caller's method, headers and body; mark the call so the backend
    // recognises a request from the packaged app.
    const base = input instanceof Request ? new Request(remote, input) : new Request(remote, init);
    const headers = new Headers(base.headers);
    headers.set("x-bq-native-app", "1");

    return original(
      new Request(remote, {
        method: base.method,
        headers,
        body: base.method === "GET" || base.method === "HEAD" ? undefined : base.body,
        credentials: "omit",
        mode: "cors",
        redirect: "follow",
        ...(base.method === "GET" || base.method === "HEAD" ? {} : { duplex: "half" }),
      } as RequestInit),
    );
  };
}
