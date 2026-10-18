import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getLegalDocument } from "@/lib/legal.functions";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/refund-policy")({
  loader: () => getLegalDocument({ data: { slug: "refund-policy" } }),
  head: ({ loaderData }) => ({
    meta: publicPageMeta({
      title: `${loaderData?.title ?? "Refund Policy"} — BQ Sqwad AI`,
      description:
        loaderData?.description ??
        "How refunds work for BQ Sqwad AI subscriptions and credits, including failed generations, billing errors and cancellations.",
      path: "/refund-policy",
    }),
    links: [canonical("/refund-policy")],
  }),
  component: RefundPolicy,
});

function RefundPolicy() {
  return <LegalDocumentView doc={Route.useLoaderData()} />;
}
