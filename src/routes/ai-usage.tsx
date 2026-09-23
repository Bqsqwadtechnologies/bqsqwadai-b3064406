import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getLegalDocument } from "@/lib/legal.functions";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/ai-usage")({
  loader: () => getLegalDocument({ data: { slug: "ai-usage" } }),
  head: ({ loaderData }) => ({
    meta: publicPageMeta({
      title: `${loaderData?.title ?? "AI Usage Policy"} — BQ Sqwad AI`,
      description:
        loaderData?.description ??
        "How BQ Sqwad AI uses AI models for chat, voice, live camera, video and learning, and how usage is metered in credits.",
      path: "/ai-usage",
    }),
    links: [canonical("/ai-usage")],
  }),
  component: AiUsage,
});

function AiUsage() {
  return <LegalDocumentView doc={Route.useLoaderData()} />;
}
