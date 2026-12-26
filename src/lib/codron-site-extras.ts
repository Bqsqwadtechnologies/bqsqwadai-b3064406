/**
 * Published-site extras shared by the server, the website and (mirrored in
 * `core/CodronSiteExtras.kt`) the Android app:
 *  - A35 SEO settings (title, description, share image, search visibility)
 *  - A34 visitor counts (page views per day + top referring sites, no personal data)
 *  - A33 visitor error reports sent back into the workspace
 *  - A8  share targets for the read-only published link
 * Pure functions only, so they are fully unit-tested.
 */

export type SiteSeo = {
  title: string;
  description: string;
  imageUrl: string;
  /** Ask search engines not to list the site. */
  hidden: boolean;
  /** Report visitor errors back into the workspace. */
  errorReports: boolean;
};

export const DEFAULT_SITE_SEO: SiteSeo = {
  title: "",
  description: "",
  imageUrl: "",
  hidden: false,
  errorReports: true,
};

const clean = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

export function normalizeSeo(raw: unknown): SiteSeo {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let imageUrl = clean(o.imageUrl, 500);
  // Only absolute https images or files inside the published site (relative paths).
  if (imageUrl && !/^https:\/\/[^\s"'<>]+$/i.test(imageUrl) && !/^[\w./-]+$/.test(imageUrl)) imageUrl = "";
  if (imageUrl.includes("..")) imageUrl = "";
  return {
    title: clean(o.title, 70),
    description: clean(o.description, 160),
    imageUrl,
    hidden: o.hidden === true,
    errorReports: o.errorReports !== false,
  };
}

/** Problems with the settings a person typed, in plain language (null = fine). */
export function seoProblem(seo: SiteSeo): string | null {
  if (seo.title && seo.title.length < 3) return "Use at least 3 characters for the page title.";
  if (seo.description && seo.description.length < 10)
    return "Write at least 10 characters for the description, or leave it empty.";
  return null;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Endpoint (inside the site) that receives visitor error reports. */
export const SITE_ERROR_PATH = "__bq/error";

function errorScript(slug: string): string {
  const url = `/sites/${slug}/${SITE_ERROR_PATH}`;
  // Tiny, dependency-free reporter: max 5 reports per page view, text/plain so
  // the sandboxed (opaque-origin) page needs no CORS preflight.
  return `<script data-bq-codron="errors">(function(){var n=0,u=${JSON.stringify(url)};function s(m,f,l,c){if(n++>=5)return;try{var b=JSON.stringify({message:String(m||"").slice(0,300),source:String(f||"").slice(0,200),line:l||0,column:c||0,page:location.pathname.slice(0,200)});if(navigator.sendBeacon)navigator.sendBeacon(u,b);else fetch(u,{method:"POST",body:b,keepalive:true});}catch(e){}}addEventListener("error",function(e){s(e.message,e.filename,e.lineno,e.colno)});addEventListener("unhandledrejection",function(e){var r=e.reason;s(r&&r.message?r.message:r,"",0,0)});})();</script>`;
}

/**
 * Adds SEO tags and the error reporter to a published HTML page. Tags the
 * person set replace the page's own; nothing changes when nothing is set.
 */
export function injectSiteHead(
  html: string,
  seo: SiteSeo,
  opts: { slug: string; url: string },
): string {
  const tags: string[] = [];
  const t = seo.title ? escapeHtml(seo.title) : "";
  const d = seo.description ? escapeHtml(seo.description) : "";
  let out = html;
  if (t) {
    if (/<title[^>]*>[\s\S]*?<\/title>/i.test(out)) out = out.replace(/<title[^>]*>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
    else tags.push(`<title>${t}</title>`);
    tags.push(`<meta property="og:title" content="${t}">`, `<meta name="twitter:title" content="${t}">`);
  }
  if (d) {
    out = out.replace(/<meta\s+name=["']description["'][^>]*>/gi, "");
    tags.push(
      `<meta name="description" content="${d}">`,
      `<meta property="og:description" content="${d}">`,
      `<meta name="twitter:description" content="${d}">`,
    );
  }
  if (seo.imageUrl) {
    const img = /^https:/i.test(seo.imageUrl) ? seo.imageUrl : `${opts.url}${seo.imageUrl.replace(/^\.?\//, "")}`;
    tags.push(
      `<meta property="og:image" content="${escapeHtml(img)}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    );
  }
  if (t || d || seo.imageUrl) tags.push(`<meta property="og:url" content="${escapeHtml(opts.url)}">`, `<meta property="og:type" content="website">`);
  if (seo.hidden) tags.push(`<meta name="robots" content="noindex, nofollow">`);
  if (seo.errorReports && !out.includes('data-bq-codron="errors"')) tags.push(errorScript(opts.slug));
  if (!tags.length) return out;
  const block = tags.join("");
  if (/<head[^>]*>/i.test(out)) return out.replace(/<head[^>]*>/i, (m) => `${m}${block}`);
  if (/<html[^>]*>/i.test(out)) return out.replace(/<html[^>]*>/i, (m) => `${m}<head>${block}</head>`);
  return block + out;
}

// ---------- A34 visitor counts ----------

export type SiteStats = {
  /** YYYY-MM-DD → page views. Last 60 days kept. */
  days: Record<string, number>;
  /** Referring site host → views (top 20 kept). */
  referrers: Record<string, number>;
  total: number;
};

export const STATS_DAYS_KEPT = 60;

export const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function normalizeStats(raw: unknown): SiteStats {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  const map = (v: unknown, keyRe: RegExp) => {
    const out: Record<string, number> = {};
    if (v && typeof v === "object")
      for (const [k, n] of Object.entries(v as Record<string, unknown>)) if (keyRe.test(k) && num(n)) out[k] = num(n);
    return out;
  };
  return {
    days: map(o.days, /^\d{4}-\d{2}-\d{2}$/),
    referrers: map(o.referrers, /^[a-z0-9.-]{1,120}$/),
    total: num(o.total),
  };
}

/** Host of a referring page, without paths or queries (no personal data); "" for direct or own site. */
export function referrerHost(referrer: string | null | undefined, ownHost: string): string {
  if (!referrer) return "";
  try {
    const h = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!h || h === ownHost.toLowerCase().replace(/^www\./, "")) return "";
    return /^[a-z0-9.-]{1,120}$/.test(h) ? h : "";
  } catch {
    return "";
  }
}

export function recordView(stats: SiteStats, now: Date, referrer = ""): SiteStats {
  const days = { ...stats.days };
  const k = dayKey(now);
  days[k] = (days[k] ?? 0) + 1;
  const cutoff = dayKey(new Date(now.getTime() - (STATS_DAYS_KEPT - 1) * 86_400_000));
  for (const d of Object.keys(days)) if (d < cutoff) delete days[d];
  let referrers = { ...stats.referrers };
  if (referrer) {
    referrers[referrer] = (referrers[referrer] ?? 0) + 1;
    const top = Object.entries(referrers).sort((a, b) => b[1] - a[1]).slice(0, 20);
    referrers = Object.fromEntries(top);
  }
  return { days, referrers, total: stats.total + 1 };
}

export type StatsSummary = {
  series: Array<{ day: string; views: number }>;
  last7: number;
  last30: number;
  today: number;
  total: number;
  topReferrers: Array<{ host: string; views: number }>;
};

export function summarizeStats(stats: SiteStats, now: Date, days = 30): StatsSummary {
  const series: Array<{ day: string; views: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = dayKey(new Date(now.getTime() - i * 86_400_000));
    series.push({ day, views: stats.days[day] ?? 0 });
  }
  const sum = (n: number) => series.slice(-n).reduce((a, b) => a + b.views, 0);
  return {
    series,
    last7: sum(7),
    last30: sum(30),
    today: series[series.length - 1]?.views ?? 0,
    total: stats.total,
    topReferrers: Object.entries(stats.referrers)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([host, views]) => ({ host, views })),
  };
}

// ---------- A33 visitor error reports ----------

export type SiteErrorReport = {
  message: string;
  source: string;
  line: number;
  column: number;
  page: string;
  count: number;
  firstAt: string;
  lastAt: string;
};

export const MAX_SITE_ERRORS = 30;

export function parseErrorReport(raw: unknown): Omit<SiteErrorReport, "count" | "firstAt" | "lastAt"> | null {
  let o: Record<string, unknown>;
  try {
    o = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!o || typeof o !== "object") return null;
  const message = clean(o.message, 300);
  if (!message) return null;
  // Keep only the file part of the source (drop origins and query strings).
  let source = clean(o.source, 200).replace(/^[a-z]+:\/\/[^/]+/i, "").replace(/[?#].*$/, "");
  source = source.replace(/^\/sites\/[a-z0-9-]+\//, "");
  const int = (v: unknown) => Math.max(0, Math.min(1_000_000, Math.trunc(Number(v) || 0)));
  return {
    message,
    source,
    line: int(o.line),
    column: int(o.column),
    page: clean(o.page, 200).replace(/^\/sites\/[a-z0-9-]+/, "") || "/",
  };
}

export function normalizeErrors(raw: unknown): SiteErrorReport[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => {
      const p = parseErrorReport(r);
      if (!p) return null;
      const o = r as Record<string, unknown>;
      return { ...p, count: Math.max(1, Math.trunc(Number(o.count) || 1)), firstAt: String(o.firstAt ?? ""), lastAt: String(o.lastAt ?? "") };
    })
    .filter((x): x is SiteErrorReport => !!x)
    .slice(0, MAX_SITE_ERRORS);
}

/** Same error again → count goes up; new errors go first; list stays short. */
export function mergeErrorReport(
  list: SiteErrorReport[],
  report: Omit<SiteErrorReport, "count" | "firstAt" | "lastAt">,
  now: Date,
): SiteErrorReport[] {
  const at = now.toISOString();
  const same = (e: SiteErrorReport) => e.message === report.message && e.source === report.source && e.line === report.line;
  const found = list.find(same);
  const rest = list.filter((e) => !same(e));
  const entry: SiteErrorReport = found
    ? { ...found, count: found.count + 1, lastAt: at, page: report.page }
    : { ...report, count: 1, firstAt: at, lastAt: at };
  return [entry, ...rest].slice(0, MAX_SITE_ERRORS);
}

/** The message sent to the agent when the person taps "Ask BQ-Codron to fix". */
export function errorFixPrompt(errors: SiteErrorReport[]): string {
  const lines = errors.slice(0, 10).map((e) => {
    const where = e.source ? ` (${e.source}${e.line ? `:${e.line}` : ""})` : "";
    return `- ${e.message}${where} on ${e.page}, seen ${e.count}×`;
  });
  return `Visitors of my published site hit these errors:\n${lines.join("\n")}\nFind the cause in the code, fix it and check the preview. Don't publish yet.`;
}

// ---------- A8 share the read-only published link ----------

export type ShareTarget = { id: "whatsapp" | "x" | "facebook" | "telegram" | "email"; label: string; url: string };

export function shareTargets(url: string, title: string): ShareTarget[] {
  const e = encodeURIComponent;
  const text = title ? `${title} — ${url}` : url;
  return [
    { id: "whatsapp", label: "WhatsApp", url: `https://wa.me/?text=${e(text)}` },
    { id: "x", label: "X", url: `https://x.com/intent/post?text=${e(title || "Take a look")}&url=${e(url)}` },
    { id: "facebook", label: "Facebook", url: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}` },
    { id: "telegram", label: "Telegram", url: `https://t.me/share/url?url=${e(url)}&text=${e(title)}` },
    { id: "email", label: "Email", url: `mailto:?subject=${e(title || "My website")}&body=${e(text)}` },
  ];
}
