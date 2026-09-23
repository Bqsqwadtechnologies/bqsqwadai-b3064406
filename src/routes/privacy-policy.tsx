import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getLegalDocument } from "@/lib/legal.functions";
import { publicPageMeta, canonical } from "@/lib/seo";

/**
 * Canonical Privacy Policy. The wording is NOT stored in this file — it is the
 * published document from the backend, editable in Admin → Legal & privacy.
 */
export const Route = createFileRoute("/privacy-policy")({
  loader: () => getLegalDocument({ data: { slug: "privacy-policy" } }),
  head: ({ loaderData }) => ({
    meta: publicPageMeta({
      title: `${loaderData?.title ?? "Privacy Policy"} — BQ Sqwad AI`,
      description:
        loaderData?.description ??
        "How BQ Sqwad AI collects, uses, stores, shares and deletes information across the website and the Android app.",
      path: "/privacy-policy",
    }),
    links: [canonical("/privacy-policy")],
  }),
  component: PrivacyPolicy,
});

function PrivacyPolicy() {
  return <LegalDocumentView doc={Route.useLoaderData()} />;
}
