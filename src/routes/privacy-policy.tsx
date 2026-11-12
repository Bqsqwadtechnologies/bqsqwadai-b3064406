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
  return (
    <>
      <div className="mx-auto max-w-4xl px-4 pt-4">
        <p className="rounded-lg border border-border/60 bg-card/50 p-3 text-sm text-muted-foreground">
          New-account welcome credits: eligible accounts receive a one-time grant of two credits
          after registration. A Firestore grant receipt linked to the account prevents duplicate
          grants. Welcome credits do not renew daily, and existing accounts are not granted them
          retroactively.
        </p>
      </div>
      <LegalDocumentView doc={Route.useLoaderData()} />
    </>
  );
}
