import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { publicPageMeta, canonical } from "@/lib/seo";

export const Route = createFileRoute("/community-guidelines")({
  head: () => ({
    meta: publicPageMeta({
      title: "Community Guidelines — BQ Sqwad AI",
      description:
        "The rules for using BQ Sqwad AI responsibly: prohibited content, respectful use of AI chat, voice, camera, video and animation features, reporting and enforcement.",
      path: "/community-guidelines",
    }),
    links: [canonical("/community-guidelines")],
  }),
  component: CommunityGuidelines,
});

function CommunityGuidelines() {
  return (
    <LegalPage
      title="Community Guidelines"
      description="How to use BQ Sqwad AI responsibly across chat, voice, live camera, video, animation and learning features."
      updated="14 August 2026"
      sections={[
        {
          h: "Who these guidelines apply to",
          body: (
            <p>
              They apply to everything you submit to or create with BQ Sqwad AI — prompts, uploads,
              voice input, camera frames, generated videos, animations and any content you share
              with others through the product.
            </p>
          ),
        },
        {
          h: "Prohibited content and behaviour",
          body: (
            <ul className="list-disc space-y-2 pl-5">
              <li>Sexual content involving minors, or any sexualisation of children.</li>
              <li>Non-consensual sexual content, or explicit content presented to minors.</li>
              <li>Violent extremism, terrorism, or incitement of violence against people.</li>
              <li>Harassment, hate speech, or attacks based on protected characteristics.</li>
              <li>Instructions for weapons, explosives, drugs or serious self-harm.</li>
              <li>Fraud, scams, malware, phishing or unauthorised access attempts.</li>
              <li>
                Impersonating a real person, or creating a speaking avatar from someone's photo or
                voice without their permission.
              </li>
              <li>Deceptive political, medical or financial misinformation.</li>
              <li>Uploading personal data about other people without a lawful basis.</li>
            </ul>
          ),
        },
        {
          h: "Using voice, camera and device features",
          body: (
            <p>
              Only point the live camera at scenes you have permission to capture, and do not use
              voice, camera or device actions to record, track or control anyone without their
              knowledge and consent.
            </p>
          ),
        },
        {
          h: "Learning and younger users",
          body: (
            <p>
              BQ Sqwad AI is not intended for children under 13. Educational and animation features
              used with young learners should be supervised by a parent, guardian or teacher.
            </p>
          ),
        },
        {
          h: "Reporting and enforcement",
          body: (
            <p>
              Report violations to{" "}
              <a href="mailto:hello@bqsqwadai.com" className="text-neon hover:underline">
                hello@bqsqwadai.com
              </a>
              . Depending on severity we may refuse a request, remove content, restrict features,
              suspend or terminate an account, and report illegal activity to the relevant
              authorities. Serious violations can result in immediate termination without refund.
            </p>
          ),
        },
      ]}
    />
  );
}