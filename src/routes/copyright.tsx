import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/copyright")({
  head: () => ({
    meta: publicPageMeta({
      title: "Copyright & IP Policy — BQ Sqwad AI",
      description:
        "BQ Sqwad AI copyright policy: ownership of generated content, our brand and characters, how to submit a takedown notice and how to file a counter-notice.",
      path: "/copyright",
    }),
    links: [canonical("/copyright")],
  }),
  component: Copyright,
});

function Copyright() {
  return (
    <LegalPage
      title="Copyright & Intellectual Property Policy"
      description="Who owns what in BQ Sqwad AI, and how to report content that infringes your rights."
      updated="14 August 2026"
      sections={[
        {
          h: "Your content",
          body: (
            <p>
              You keep the rights to the material you upload. You grant us the limited licence we
              need to store and process it in order to run the feature you requested. You confirm
              that you own or are licensed to use everything you upload, including photos, voices,
              audio and video of other people.
            </p>
          ),
        },
        {
          h: "Generated output",
          body: (
            <p>
              Subject to our Terms and Community Guidelines, you may use the text, images, video,
              animation and audio you generate, including commercially. AI output may not always be
              unique, and copyright protection for AI-generated material differs by country, so we
              cannot guarantee exclusivity.
            </p>
          ),
        },
        {
          h: "Our intellectual property",
          body: (
            <p>
              The BQ Sqwad AI name, logo, software, product design, and our original characters and
              worlds — including the official animation characters and the LANDLY universe — belong
              to BQ Sqwad Technologies. Do not copy, resell or misrepresent them as your own, and do
              not use our brand in a way that implies partnership or endorsement.
            </p>
          ),
        },
        {
          h: "Submitting a takedown notice",
          body: (
            <>
              <p>
                If you believe content in BQ Sqwad AI infringes your copyright, email{" "}
                <a href="mailto:hello@bqsqwadai.com" className="text-neon hover:underline">
                  hello@bqsqwadai.com
                </a>{" "}
                with the subject "Copyright notice" and include:
              </p>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li>Identification of the work you say is infringed;</li>
                <li>The exact location (URL or in-app reference) of the material;</li>
                <li>Your name, address, email and, where relevant, the rights holder you act for;</li>
                <li>
                  A statement that you believe in good faith the use is unauthorised, and that the
                  information in your notice is accurate.
                </li>
              </ul>
            </>
          ),
        },
        {
          h: "Our response and counter-notices",
          body: (
            <p>
              We acknowledge valid notices within 5 business days and may remove or restrict the
              material while we review it. Repeat infringement leads to account termination. If your
              content was removed and you believe that was a mistake, reply to us with a
              counter-notice explaining why you have the right to use it.
            </p>
          ),
        },
      ]}
    />
  );
}