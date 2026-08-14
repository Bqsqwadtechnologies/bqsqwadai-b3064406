import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/refund-policy")({
  head: () => ({
    meta: publicPageMeta({
      title: "Refund Policy — BQ Sqwad AI",
      description:
        "How refunds work for BQ Sqwad AI subscriptions and credits, including failed generations, billing errors, cancellations and how to request a review.",
      path: "/refund-policy",
    }),
    links: [canonical("/refund-policy")],
  }),
  component: RefundPolicy,
});

function RefundPolicy() {
  return (
    <LegalPage
      title="Refund Policy"
      description="How billing, cancellations and refunds work for BQ Sqwad AI subscriptions and credits."
      updated="14 August 2026"
      sections={[
        {
          h: "Subscriptions",
          body: (
            <p>
              BQ Sqwad AI is sold as recurring subscriptions (daily, weekly, monthly and yearly)
              that include a credit allowance. Cancelling stops future charges; access continues
              until the end of the period you already paid for. We do not pro-rate part-used
              periods.
            </p>
          ),
        },
        {
          h: "Credits",
          body: (
            <p>
              Credits are consumed as you use AI features. Credits that have already been spent on a
              successfully delivered generation are not refundable. Unused credits from a cancelled
              or expired subscription are not converted to cash.
            </p>
          ),
        },
        {
          h: "Automatic refunds for failed work",
          body: (
            <p>
              If a request fails, or a generated video or audio file is not playable, the credits
              reserved for it are automatically returned to your balance by our billing engine. You
              do not need to contact us for this.
            </p>
          ),
        },
        {
          h: "When we do issue money refunds",
          body: (
            <ul className="list-disc space-y-2 pl-5">
              <li>Duplicate or double charges for the same billing period.</li>
              <li>A charge taken after a valid cancellation.</li>
              <li>A payment where the paid allowance was never delivered to your account.</li>
              <li>Where a refund is required by applicable consumer law.</li>
            </ul>
          ),
        },
        {
          h: "How to request a refund",
          body: (
            <p>
              Email{" "}
              <a href="mailto:hello@bqsqwadai.com" className="text-neon hover:underline">
                hello@bqsqwadai.com
              </a>{" "}
              from your account address within 14 days of the charge, including the date, amount and
              what went wrong. We review requests within 5 business days. Approved refunds are
              returned through the original payment method by our payment processor, which can take
              a further 5–10 business days.
            </p>
          ),
        },
        {
          h: "Purchases made through an app store",
          body: (
            <p>
              If you paid through a mobile app store rather than on bqsqwadai.com, that store's own
              refund process applies and refunds must be requested from the store.
            </p>
          ),
        },
      ]}
    />
  );
}