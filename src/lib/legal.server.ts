/**
 * Legal & Privacy document store (server side).
 *
 * Firestore layout
 *  - legalDocs/{slug}                   the published document users see
 *  - legalDrafts/{slug}                 administrator working copy (never public)
 *  - legalVersions/{slug}__{version}    immutable snapshot of every publish
 *
 * A document is seeded from `LEGAL_DEFAULTS` the first time it is read, so the
 * public pages always render even before an administrator has touched them.
 */
import {
  defaultLegalDocument,
  isLegalSlug,
  LEGAL_SLUGS,
  type LegalDocument,
  type LegalSection,
  type LegalSlug,
} from "./legal-content";

const docPath = (slug: LegalSlug) => `legalDocs/${slug}`;
const draftPath = (slug: LegalSlug) => `legalDrafts/${slug}`;
const versionPath = (slug: LegalSlug, version: number) => `legalVersions/${slug}__${version}`;

function coerceSections(value: unknown, fallback: LegalSection[]): LegalSection[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<string>();
  const sections: LegalSection[] = [];
  for (const raw of value) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const heading = typeof row.heading === "string" ? row.heading.trim() : "";
    const body = typeof row.body === "string" ? row.body : "";
    if (!heading && !body) continue;
    let id = typeof row.id === "string" && row.id.trim() ? slugifyId(row.id) : slugifyId(heading);
    if (!id) id = `section-${sections.length + 1}`;
    while (seen.has(id)) id = `${id}-2`;
    seen.add(id);
    sections.push({ id, heading: heading || "Section", body });
  }
  return sections.length ? sections : fallback;
}

export function slugifyId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function coerceDocument(slug: LegalSlug, row: Record<string, unknown> | null): LegalDocument {
  const base = defaultLegalDocument(slug);
  if (!row) return base;
  const str = (key: keyof LegalDocument, fallback: string) =>
    typeof row[key] === "string" && (row[key] as string).trim() ? (row[key] as string) : fallback;
  return {
    slug,
    title: str("title", base.title),
    description: str("description", base.description),
    updated: str("updated", base.updated),
    sections: coerceSections(row.sections, base.sections),
    version: Number(row.version) > 0 ? Number(row.version) : base.version,
    published: row.published !== false,
    ...(typeof row.publishedAt === "string" ? { publishedAt: row.publishedAt } : {}),
    ...(typeof row.publishedBy === "string" ? { publishedBy: row.publishedBy } : {}),
    ...(typeof row.updatedAt === "string" ? { updatedAt: row.updatedAt } : {}),
  };
}

/** The document the public website and the Android app must render. */
export async function getPublishedLegalDocument(slug: string): Promise<LegalDocument> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const row = await admin.adminGetDoc(docPath(slug)).catch(() => null);
  return coerceDocument(slug, (row as Record<string, unknown> | null) ?? null);
}

/**
 * What the PUBLIC may see. A document the admin has hidden keeps its title but
 * none of its content, so the page and API never leak unpublished wording.
 */
export async function getPublicLegalDocument(slug: string): Promise<LegalDocument> {
  const doc = await getPublishedLegalDocument(slug);
  if (doc.published) return doc;
  return {
    ...doc,
    description: "This document is currently unavailable.",
    sections: [
      {
        id: "unavailable",
        heading: "Currently unavailable",
        body: "This document is not published right now. Please check back later or contact support.",
      },
    ],
  } as LegalDocument;
}

/** Public list — hidden documents are left out entirely. */
export async function listPublishedLegalDocuments(): Promise<LegalDocument[]> {
  const docs = await Promise.all(LEGAL_SLUGS.map((slug) => getPublishedLegalDocument(slug)));
  return docs.filter((d) => d.published);
}

/** The administrator working copy — falls back to the published document. */
export async function getLegalDraft(slug: string): Promise<LegalDocument> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const row = await admin.adminGetDoc(draftPath(slug)).catch(() => null);
  if (!row) return getPublishedLegalDocument(slug);
  return coerceDocument(slug, row as Record<string, unknown>);
}

export type LegalDraftInput = {
  title?: string;
  description?: string;
  updated?: string;
  sections?: Array<{ id?: string; heading: string; body: string }>;
};

export async function saveLegalDraft(
  slug: string,
  patch: LegalDraftInput,
  actor: string,
): Promise<LegalDocument> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const current = await getLegalDraft(slug);
  const next: LegalDocument = {
    ...current,
    ...(patch.title?.trim() ? { title: patch.title.trim() } : {}),
    ...(patch.description?.trim() ? { description: patch.description.trim() } : {}),
    ...(patch.updated?.trim() ? { updated: patch.updated.trim() } : {}),
    ...(patch.sections ? { sections: coerceSections(patch.sections, current.sections) } : {}),
    updatedAt: new Date().toISOString(),
  };
  await admin.adminSetDoc(draftPath(slug), { ...next, updatedBy: actor }, false);
  return next;
}

/** Publishes the draft: snapshots the live version, then replaces it. */
export async function publishLegalDraft(slug: string, actor: string): Promise<LegalDocument> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const [live, draft] = await Promise.all([getPublishedLegalDocument(slug), getLegalDraft(slug)]);
  const now = new Date().toISOString();

  await admin.adminSetDoc(
    versionPath(slug, live.version),
    { ...live, slug, archivedAt: now, archivedBy: actor },
    false,
  );

  const next: LegalDocument = {
    ...draft,
    version: live.version + 1,
    published: true,
    publishedAt: now,
    publishedBy: actor,
    updatedAt: now,
  };
  await admin.adminSetDoc(docPath(slug), next, false);
  await admin.adminSetDoc(draftPath(slug), next, false);
  return next;
}

/** Hides the document from the public pages without losing the content. */
export async function setLegalPublished(
  slug: string,
  published: boolean,
  actor: string,
): Promise<LegalDocument> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const live = await getPublishedLegalDocument(slug);
  const next = { ...live, published, updatedAt: new Date().toISOString(), publishedBy: actor };
  await admin.adminSetDoc(docPath(slug), next, false);
  return next;
}

export type LegalVersionSummary = {
  slug: LegalSlug;
  version: number;
  title: string;
  updated: string;
  archivedAt: string;
  sectionCount: number;
};

export async function listLegalVersions(slug: string): Promise<LegalVersionSummary[]> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const rows = await admin.adminListDocs("legalVersions").catch(() => []);
  return rows
    .filter((row) => (row as Record<string, unknown>).slug === slug)
    .map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        slug,
        version: Number(row.version) || 0,
        title: typeof row.title === "string" ? row.title : slug,
        updated: typeof row.updated === "string" ? row.updated : "",
        archivedAt: typeof row.archivedAt === "string" ? row.archivedAt : "",
        sectionCount: Array.isArray(row.sections) ? row.sections.length : 0,
      };
    })
    .sort((a, b) => b.version - a.version);
}

/** Loads an archived version into the draft so it can be previewed and published. */
export async function restoreLegalVersion(
  slug: string,
  version: number,
  actor: string,
): Promise<LegalDocument> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const row = await admin.adminGetDoc(versionPath(slug, version)).catch(() => null);
  if (!row) throw new Error("That version is no longer available.");
  const restored = coerceDocument(slug, row as Record<string, unknown>);
  return saveLegalDraft(
    slug,
    {
      title: restored.title,
      description: restored.description,
      updated: restored.updated,
      sections: restored.sections,
    },
    actor,
  );
}
