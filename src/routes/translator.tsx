import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { LazyPanel } from "@/components/LazyPanel";

const AudioTranslator = lazy(() =>
  import("@/components/translator/AudioTranslator").then((m) => ({ default: m.AudioTranslator })),
);

export const Route = createFileRoute("/translator")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Audio Translator — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Record or upload audio, get an accurate transcript, translate it into multiple languages and play or download the results.",
      },
      { property: "og:title", content: "Audio Translator — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Speech to text, multi-language translation and spoken playback in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TranslatorPage,
});

function TranslatorPage() {
  return (
    <Layout>
      <RequireAuth>
        <PageHeader
          eyebrow="Audio tools"
          title="Audio Translator"
          description="Record or upload a clip, review the transcript, then translate it into as many languages as you need."
        />
        <div className="px-4 py-8 sm:px-6">
          <LazyPanel>
            <AudioTranslator />
          </LazyPanel>
        </div>
      </RequireAuth>
    </Layout>
  );
}
