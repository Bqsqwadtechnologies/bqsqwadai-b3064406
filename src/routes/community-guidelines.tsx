import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getLegalDocument } from "@/lib/legal.functions";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/community-guidelines")({
  loader: () => getLegalDocument({ data: { slug: "community-guidelines" } }),
  head: ({ loaderData }) => ({
    meta: publicPageMeta({
      title: `${loaderData?.title ?? "Community Guidelines"} — BQ Sqwad AI`,
      description:
        loaderData?.description ??
        "The rules for using BQ Sqwad AI responsibly: prohibited content, respectful use of AI features, reporting and enforcement.",
      path: "/community-guidelines",
    }),
    links: [canonical("/community-guidelines")],
  }),
  component: CommunityGuidelines,
});

function CommunityGuidelines() {
  return <LegalDocumentView doc={Route.useLoaderData()} />;
}
