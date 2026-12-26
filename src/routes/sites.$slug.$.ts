/**
 * Published BQ-Codron websites: /sites/<slug>/<path>.
 *
 * Every response carries a CSP sandbox so a published page runs in an opaque
 * origin and can never reach the BQ Sqwad AI session, cookies or storage.
 */
import { createFileRoute } from "@tanstack/react-router";

const SANDBOX_HEADERS: Record<string, string> = {
  "content-security-policy":
    "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-pointer-lock",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  // Assets are requested from an opaque origin (module scripts use CORS).
  "access-control-allow-origin": "*",
};

function notFound(message = "This site is not published.") {
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found</title><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#0b0b12;color:#e5e5ea"><div style="text-align:center"><h1 style="font-size:20px">${message}</h1><p style="opacity:.7">Built with BQ-Codron</p></div></body>`;
  return new Response(html, {
    status: 404,
    headers: { ...SANDBOX_HEADERS, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function serve(request: Request, slug: string, splat: string): Promise<Response> {
  const pub = await import("@/lib/codron-publish.server");
  if (!pub.SITE_SLUG_RE.test(slug)) return notFound();
  const url = new URL(request.url);
  // Relative asset paths need the trailing slash on the site root.
  if (!splat && !url.pathname.endsWith("/")) {
    return Response.redirect(`${url.origin}/sites/${slug}/${url.search}`, 301);
  }
  const site = await pub.getSite(slug).catch(() => null);
  if (!site || site.offline || site.liveVersion < 1) return notFound();
  let decoded = splat || "";
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return notFound("Page not found.");
  }
  const parts = decoded
    .split("/")
    .filter((p) => p && p !== "." && p !== "..");
  let path = parts.join("/");
  if (!path || splat.endsWith("/")) path = path ? `${path}/index.html` : "index.html";
  const { downloadObject } = await import("@/lib/gcs-storage.server");
  const prefix = pub.siteObjectPrefix(slug, site.liveVersion);
  let body: ArrayBuffer | null = await downloadObject(`${prefix}/${path}`).catch(() => null);
  // Single-page apps: unknown routes without a file extension fall back to index.html.
  if (!body && !/\.[a-z0-9]{1,8}$/i.test(path)) {
    path = "index.html";
    body = await downloadObject(`${prefix}/${path}`).catch(() => null);
  }
  if (!body) return notFound("Page not found.");
  const isHtml = /\.html?$/i.test(path);
  let payload: ArrayBuffer | string = body;
  if (isHtml) {
    const extras = await import("@/lib/codron-site-extras");
    // A35: the owner's title, description, share image and search visibility; A33: error reporter.
    payload = extras.injectSiteHead(new TextDecoder().decode(body), site.seo, { slug, url: site.url });
    // A34: count page views (no personal data: only the day and the referring site's host).
    if (request.method === "GET" && request.headers.get("sec-purpose") !== "prefetch") {
      const ref = extras.referrerHost(request.headers.get("referer"), url.hostname);
      void pub.recordSiteView(slug, ref);
    }
  }
  return new Response(request.method === "HEAD" ? null : payload, {
    status: 200,
    headers: {
      ...SANDBOX_HEADERS,
      "content-type": pub.contentTypeFor(path),
      "cache-control": isHtml ? "public, max-age=60" : "public, max-age=3600",
    },
  });
}

export const Route = createFileRoute("/sites/$slug/$")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        serve(request, (params as { slug: string }).slug, (params as { _splat?: string })._splat ?? ""),
      // A33: visitor error reports from the published page's reporter script.
      POST: async ({ request, params }) => {
        const p = params as { slug: string; _splat?: string };
        if ((p._splat ?? "") !== "__bq/error") return new Response(null, { status: 404, headers: SANDBOX_HEADERS });
        const text = (await request.text().catch(() => "")).slice(0, 4097);
        const pub = await import("@/lib/codron-publish.server");
        await pub.reportSiteError(p.slug, text).catch(() => false);
        return new Response(null, { status: 204, headers: SANDBOX_HEADERS });
      },
      HEAD: ({ request, params }) =>
        serve(request, (params as { slug: string }).slug, (params as { _splat?: string })._splat ?? ""),
    },
  },
});
