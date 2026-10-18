/**
 * Shared, read-only legal content endpoint.
 *
 * The website renders these documents directly; any other client (for example
 * the BQ Sqwad AI Android app) reads the SAME published documents from here, so
 * the backend stays the single source of truth for legal and consent wording.
 *
 *   GET /api/public/legal            → { documents: [...] }
 *   GET /api/public/legal?slug=terms → { document: {...} }
 */
import { createFileRoute } from "@tanstack/react-router";
import { isLegalSlug } from "@/lib/legal-content";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60",
    },
  });

export const Route = createFileRoute("/api/public/legal")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const slug = new URL(request.url).searchParams.get("slug");
        const legal = await import("@/lib/legal.server");
        if (slug) {
          if (!isLegalSlug(slug)) return json({ error: "Unknown document." }, 404);
          const doc = await legal.getPublishedLegalDocument(slug);
          if (!doc.published) return json({ error: "This document is currently unavailable." }, 404);
          return json({ document: doc });
        }
        return json({ documents: await legal.listPublishedLegalDocuments() });
      },
    },
  },
});
