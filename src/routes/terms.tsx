import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getLegalDocument } from "@/lib/legal.functions";
import { publicPageMeta, canonical } from "@/lib/seo";

/** Canonical Terms & Conditions, served from the backend legal store. */
export const Route = createFileRoute("/terms")({
  loader: () => getLegalDocument({ data: { slug: "terms" } }),
  head: ({ loaderData }) => ({
    meta: publicPageMeta({
      title: `${loaderData?.title ?? "Terms & Conditions"} — BQ Sqwad AI`,
      description:
        loaderData?.description ??
        "The terms that govern your use of BQ Sqwad AI, including accounts, AI output, credits and subscription renewals.",
      path: "/terms",
    }),
    links: [canonical("/terms")],
  }),
  component: Terms,
});

function Terms() {
  return <LegalDocumentView doc={Route.useLoaderData()} />;
}
