// Normalizes and validates the Composio Connect Link returned by the
// connector Worker. Composio v3/v3.1 returns `redirect_url` (snake_case);
// the Worker may normalize it to `redirectUrl`. Only official hosted
// Connect Link hosts over HTTPS with a /link/ path are ever accepted.

export const TRUSTED_COMPOSIO_HOSTS = new Set(["app.composio.dev", "connect.composio.dev"]);

type LinkPayload = {
  redirectUrl?: unknown;
  redirect_url?: unknown;
  data?: { redirectUrl?: unknown; redirect_url?: unknown } | null;
};

export function extractComposioRedirect(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as LinkPayload;
  const candidates = [p.redirectUrl, p.redirect_url, p.data?.redirectUrl, p.data?.redirect_url];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

export type ComposioLinkCheck =
  | { ok: true; url: string }
  | { ok: false; reason: "invalid" | "untrusted" };

export function validateComposioRedirect(raw: string): ComposioLinkCheck {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (
    url.protocol !== "https:" ||
    !TRUSTED_COMPOSIO_HOSTS.has(url.hostname.toLowerCase()) ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== "" ||
    !url.pathname.startsWith("/link/")
  ) {
    return { ok: false, reason: "untrusted" };
  }
  return { ok: true, url: url.toString() };
}
