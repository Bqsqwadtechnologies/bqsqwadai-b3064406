/**
 * Legal & Privacy document store (server side).
 *
 * Firestore: legalDocs/{slug}, legalDrafts/{slug}, legalVersions/{slug}__{version}
 * Seeded from LEGAL_DEFAULTS. Public responses are scrubbed of vendor/admin brands
 * and always include Teams sections for privacy + terms.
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

/** Remove vendor / internal product names from customer-facing legal text. */
function scrubPublicBody(body: string): string {
  let t = body;
  const pairs: Array<[RegExp, string]> = [
    [/\bOpenAI\b/gi, "our language models"],
    [/\bGoogle Gemini\b/gi, "our long-form analysis models"],
    [/\bGemini\b/gi, "our analysis models"],
    [/\bChatGPT\b/gi, "our assistant"],
    [/\bGPT-?[0-9][\w.-]*/gi, "our language models"],
    [/\bClaude\b/gi, "our language models"],
    [/\bAnthropic\b/gi, "our language models"],
    [/\bLovable\b/gi, "our hosting platform"],
    [/\bComposio\b/gi, "our connector service"],
    [/\bHeyGen\b/gi, "our avatar video service"],
    [/\bTavily\b/gi, "our web research service"],
    [/\bAdmin Control Center\b/gi, "our internal operations tools"],
    [/\bAPI keys?\b/gi, "service credentials"],
    [/provider credentials/gi, "service credentials"],
    [/\\bproviders?\\b/gi, "external services"],
    [/\\badmin dashboard\\b/gi, "account controls"],
    [/AI providers we use as processors/gi, "specialised processing services we use"],
    [/our cloud and AI providers/gi, "our cloud and processing partners"],
  ];
  for (const [re, rep] of pairs) t = t.replace(re, rep);
  return t;
}

function scrubDocument(doc: LegalDocument): LegalDocument {
  return {
    ...doc,
    sections: doc.sections.map((s) => ({
      ...s,
      heading: scrubPublicBody(s.heading),
      body: scrubPublicBody(s.body),
    })),
  };
}

const TEAMS_PRIVACY: LegalSection = {
  id: "teams",
  heading: "Teams and shared workspaces",
  body: `When you create or join a team on BQ Sqwad AI:

- We store the team name, username, description, visibility (public or private), membership list, roles, and messages you send in team projects.
- Public teams may appear in search results. Private teams are only reachable by people who know the team link or username, and joining may require approval by a team owner or team manager.
- Messages and files you share in a team are visible to other active members of that team.
- Optional: you may allow your personal credit balance to be used for AI assistance inside a specific team. That choice is stored with your membership and you can turn it off at any time. We record when credits are used so balances stay accurate.
- Team credit balances belong to the team workspace, not to individual members, unless you have opted to contribute your own credits.
- You can leave a team (except when you are the sole owner; ownership must be transferred first). After you leave, you no longer receive new team messages.
- Notifications about invites, join requests, tasks, and system notices may be delivered in the product and, if you enable them, as device notifications.

We process this information to provide the service you requested, keep accounts secure, and operate credit balances fairly.`,
};

const TEAMS_TERMS: LegalSection = {
  id: "teams",
  heading: "Teams",
  body: `- You are responsible for content you post in a team and for who you invite.
- Team owners and managers may approve or reject join requests for private teams and may remove members according to the product’s controls.
- AI replies in a team are generated only when a member explicitly asks the assistant. Ordinary member-to-member messages do not call AI; the sender pays the platform-configured per-message credit price from their personal balance.
- Credit prices and product pricing are set by BQ Sqwad Technologies for the service as a whole. Individual teams cannot set or change platform prices.
- Misuse of teams (spam, harassment, unlawful content) may result in suspension of the team or related accounts under these Terms.`,
};

function ensureTeamsSections(doc: LegalDocument): LegalDocument {
  if (doc.slug === "privacy-policy" && !doc.sections.some((s) => s.id === "teams")) {
    const idx = doc.sections.findIndex((s) => s.id === "how-we-use");
    const sections = [...doc.sections];
    sections.splice(idx >= 0 ? idx + 1 : sections.length, 0, TEAMS_PRIVACY);
    return { ...doc, sections };
  }
  if (doc.slug === "terms" && !doc.sections.some((s) => s.id === "teams")) {
    const idx = doc.sections.findIndex((s) => s.id === "your-content");
    const sections = [...doc.sections];
    sections.splice(idx >= 0 ? idx + 1 : sections.length, 0, TEAMS_TERMS);
    return { ...doc, sections };
  }
  return doc;
}

/** Rewrite the old "AI processing and providers" heading for public readers. */
function softenAiProcessing(doc: LegalDocument): LegalDocument {
  return {
    ...doc,
    sections: doc.sections.map((s) => {
      if (s.id === "ai-processing") {
        return {
          ...s,
          heading: "How AI requests are processed",
          body: scrubPublicBody(
            s.body.includes("OpenAI") || s.body.includes("Gemini")
              ? `To answer you, relevant prompt content and context are sent to specialised processing services that act only as processors for that request. They are contractually restricted to handling the request and may not use your content to train their own models.

Different features (chat, long-form analysis, image or video generation, speech and transcription) may use different specialised services. Service credentials are held only on our servers and are never shipped inside the Android app.`
              : s.body,
          ),
        };
      }
      return s;
    }),
  };
}

function preparePublic(doc: LegalDocument): LegalDocument {
  return scrubDocument(softenAiProcessing(ensureTeamsSections(doc)));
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

export async function getPublishedLegalDocument(slug: string): Promise<LegalDocument> {
  if (!isLegalSlug(slug)) throw new Error("Unknown legal document.");
  const admin = await import("./firebase-admin.server");
  const row = await admin.adminGetDoc(docPath(slug)).catch(() => null);
  return coerceDocument(slug, (row as Record<string, unknown> | null) ?? null);
}

export async function getPublicLegalDocument(slug: string): Promise<LegalDocument> {
  const doc = await getPublishedLegalDocument(slug);
  if (!doc.published) {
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
  return preparePublic({
    ...doc,
    updated: doc.updated || "29 October 2026",
  });
}

export async function listPublishedLegalDocuments(): Promise<LegalDocument[]> {
  const docs = await Promise.all(LEGAL_SLUGS.map((slug) => getPublishedLegalDocument(slug)));
  return docs.filter((d) => d.published).map((d) => preparePublic(d));
}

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
