/**
 * Central SEO constants and helpers (client-safe).
 *
 * One place for the production domain, brand name and social preview image so
 * every route emits consistent, self-referencing metadata.
 */

export const SITE_URL = "https://bqsqwadai.com";
export const BRAND = "BQ Sqwad AI";
/** Square brand icon that genuinely exists on the production domain. */
export const OG_IMAGE = `${SITE_URL}/icon-512.png`;

export function absoluteUrl(path: string) {
  if (path === "/") return `${SITE_URL}/`;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

type MetaEntry = Record<string, string>;

/**
 * Full metadata set for one public, indexable page: title, description,
 * Open Graph, Twitter and a self-referencing og:url.
 */
export const DEFAULT_DESCRIPTION = "BQ Sqwad AI — the AI that grows with you. A unified AI operating environment for chat, vision, agents, and creation.";

export function publicPageMeta(opts: {
  title: string;
  description?: string;
  path: string;
  ogTitle?: string;
  ogDescription?: string;
  type?: "website" | "article";
}): MetaEntry[] {
  const url = absoluteUrl(opts.path);
  const description = opts.description ?? DEFAULT_DESCRIPTION;
  const ogTitle = opts.ogTitle ?? opts.title;
  const ogDescription = opts.ogDescription ?? description;
  return [
    { title: opts.title },
    { name: "description", content: description },
    { property: "og:title", content: ogTitle },
    { property: "og:description", content: ogDescription },
    { property: "og:type", content: opts.type ?? "website" },
    { property: "og:site_name", content: BRAND },
    { property: "og:url", content: url },
    { property: "og:image", content: OG_IMAGE },
    { name: "twitter:card", content: "summary" },
    { name: "twitter:title", content: ogTitle },
    { name: "twitter:description", content: ogDescription },
    { name: "twitter:image", content: OG_IMAGE },
  ];
}

/** Canonical link entry for a public page. */
export function canonical(path: string) {
  return { rel: "canonical", href: absoluteUrl(path) };
}

/** Metadata for pages that must never be indexed (auth, account, private app). */
export function privatePageMeta(title: string, description: string): MetaEntry[] {
  return [
    { title },
    { name: "description", content: description },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

/** BreadcrumbList JSON-LD for a page nested under the homepage. */
export function breadcrumbScript(name: string, path: string) {
  return {
    type: "application/ld+json",
    children: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: BRAND, item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name, item: absoluteUrl(path) },
      ],
    }),
  };
}
