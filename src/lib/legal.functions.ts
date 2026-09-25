/**
 * Legal & Privacy content API.
 *
 *   getLegalDocument()      public — the published document a page renders
 *   getLegalDocuments()     public — every published document (nav / apps)
 *   getLegalAdminState()    admin  — draft + live + version history
 *   saveLegalDraftFn()      admin  — save the working copy
 *   publishLegalDraftFn()   admin  — publish, snapshotting the live version
 *   setLegalPublishedFn()   admin  — publish / unpublish a document
 *   restoreLegalVersionFn() admin  — load an old version back into the draft
 *
 * Every administrator call is verified on the server with the existing
 * `requirePermission` gate and written to the existing audit log.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { LEGAL_SLUGS } from "./legal-content";

const slugSchema = z.enum(LEGAL_SLUGS);
const adminInput = z.object({ idToken: z.string().min(20) });

const sectionSchema = z.object({
  id: z.string().max(64).optional(),
  heading: z.string().min(1).max(200),
  body: z.string().max(200_000),
});

/** Public: the document the website and any other client must render. */
export const getLegalDocument = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ slug: slugSchema }).parse(data))
  .handler(async ({ data }) => {
    const { getPublishedLegalDocument } = await import("./legal.server");
    return getPublishedLegalDocument(data.slug);
  });

/** Public: all published legal documents, for menus and mobile clients. */
export const getLegalDocuments = createServerFn({ method: "GET" }).handler(async () => {
  const { listPublishedLegalDocuments } = await import("./legal.server");
  return listPublishedLegalDocuments();
});

async function guard(idToken: string) {
  const access = await import("./admin-access.server");
  const guardMod = await import("./learning-guard.server");
  return access.requirePermission(idToken, "system.manage", await guardMod.callerIp());
}

async function audit(
  identity: { uid: string; email?: string | null },
  action: string,
  target: string,
  metadata?: Record<string, unknown>,
) {
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: identity.uid,
    actorEmail: identity.email ?? null,
    action,
    target,
    ...(metadata ? { metadata } : {}),
  });
}

export const getLegalAdminState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => adminInput.extend({ slug: slugSchema }).parse(data))
  .handler(async ({ data }) => {
    await guard(data.idToken);
    const legal = await import("./legal.server");
    const [draft, live, versions] = await Promise.all([
      legal.getLegalDraft(data.slug),
      legal.getPublishedLegalDocument(data.slug),
      legal.listLegalVersions(data.slug),
    ]);
    return { draft, live, versions };
  });

export const saveLegalDraftFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    adminInput
      .extend({
        slug: slugSchema,
        title: z.string().min(1).max(200).optional(),
        description: z.string().max(600).optional(),
        updated: z.string().min(1).max(80).optional(),
        sections: z.array(sectionSchema).max(200).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const identity = await guard(data.idToken);
    const { saveLegalDraft } = await import("./legal.server");
    const draft = await saveLegalDraft(
      data.slug,
      {
        ...(data.title ? { title: data.title } : {}),
        ...(data.description ? { description: data.description } : {}),
        ...(data.updated ? { updated: data.updated } : {}),
        ...(data.sections ? { sections: data.sections } : {}),
      },
      identity.email ?? identity.uid,
    );
    await audit(identity, "legal.draft.save", data.slug, { sections: draft.sections.length });
    return draft;
  });

export const publishLegalDraftFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => adminInput.extend({ slug: slugSchema }).parse(data))
  .handler(async ({ data }) => {
    const identity = await guard(data.idToken);
    const { publishLegalDraft } = await import("./legal.server");
    const next = await publishLegalDraft(data.slug, identity.email ?? identity.uid);
    await audit(identity, "legal.publish", data.slug, { version: next.version });
    return next;
  });

export const setLegalPublishedFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    adminInput.extend({ slug: slugSchema, published: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    const identity = await guard(data.idToken);
    const { setLegalPublished } = await import("./legal.server");
    const next = await setLegalPublished(data.slug, data.published, identity.email ?? identity.uid);
    await audit(identity, data.published ? "legal.published" : "legal.unpublished", data.slug);
    return next;
  });

export const restoreLegalVersionFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    adminInput.extend({ slug: slugSchema, version: z.number().int().min(1) }).parse(data),
  )
  .handler(async ({ data }) => {
    const identity = await guard(data.idToken);
    const { restoreLegalVersion } = await import("./legal.server");
    const draft = await restoreLegalVersion(
      data.slug,
      data.version,
      identity.email ?? identity.uid,
    );
    await audit(identity, "legal.version.restore", data.slug, { version: data.version });
    return draft;
  });
