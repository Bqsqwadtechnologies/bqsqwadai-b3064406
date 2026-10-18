import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getLegalDocument } from "@/lib/legal.functions";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/copyright")({
  loader: () => getLegalDocument({ data: { slug: "copyright" } }),
  head: ({ loaderData }) => ({
    meta: publicPageMeta({
      title: `${loaderData?.title ?? "Copyright & IP Policy"} — BQ Sqwad AI`,
      description:
        loaderData?.description ??
        "Ownership of generated content, the BQ Sqwad AI brand, and how to submit a takedown notice or counter-notice.",
      path: "/copyright",
    }),
    links: [canonical("/copyright")],
  }),
  component: CopyrightPolicy,
});

function CopyrightPolicy() {
  return <LegalDocumentView doc={Route.useLoaderData()} />;
}
