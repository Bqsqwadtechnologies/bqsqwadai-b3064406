import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/ai-usage")({
  head: () => ({
    meta: publicPageMeta({
      title: "AI Usage Policy — BQ Sqwad AI",
      description:
        "How BQ Sqwad AI uses AI models for chat, voice, live camera, video, animation and learning, what limitations to expect, how credits are metered and who owns the output.",
      path: "/ai-usage",
    }),
    links: [canonical("/ai-usage")],
  }),
  component: AiUsage,
});

function AiUsage() {
  return (
    <LegalPage
      title="AI Usage Policy"
      description="What our AI features do, how your input is processed, how usage is metered in credits and what to expect from AI output."
      updated="14 August 2026"
      sections={[
        {
          h: "How AI is used in the product",
          body: (
            <ul className="list-disc space-y-2 pl-5">
              <li>Text chat and the general assistant, including business and learning modes.</li>
              <li>Live voice conversation, speech-to-text transcription and text-to-speech.</li>
              <li>Live camera assistance, where frames are analysed to answer your question.</li>
              <li>Image, video, presenter/avatar video, animation and music generation and editing.</li>
              <li>Translation and summarisation of text and audio you provide.</li>
            </ul>
          ),
        },
        {
          h: "How your input is processed",
          body: (
            <p>
              Your prompts and the relevant context are sent over encrypted connections to vetted AI
              model providers acting as our processors. They are contractually restricted to
              processing your content only to return a result, and are not permitted to use it to
              train their models. Details of storage and retention are in the{" "}
              <a href="/privacy-policy" className="text-neon hover:underline">
                Privacy Policy
              </a>
              .
            </p>
          ),
        },
        {
          h: "Limitations you should expect",
          body: (
            <p>
              AI output is generated automatically and can be incomplete, outdated or wrong. It is
              not professional legal, medical, financial or safety advice. Always verify important
              information independently before relying on it, and never rely on the assistant in an
              emergency.
            </p>
          ),
        },
        {
          h: "Credits and metering",
          body: (
            <p>
              Usage is metered in BQ Credits. Text and voice requests are charged based on the
              actual tokens consumed and the model tier used; video, video editing and cartoon
              animation are charged by quality and duration at the rates shown in the product before
              you generate. Credits reserved for a request that fails are returned automatically.
            </p>
          ),
        },
        {
          h: "Your responsibilities and ownership",
          body: (
            <p>
              You must have the rights to everything you upload, and your use must follow our{" "}
              <a href="/community-guidelines" className="text-neon hover:underline">
                Community Guidelines
              </a>
              . Subject to those terms, you own the content you generate and are responsible for how
              you publish or use it, including labelling AI-generated media where required.
            </p>
          ),
        },
      ]}
    />
  );
}