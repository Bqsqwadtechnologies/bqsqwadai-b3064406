import { createFileRoute } from "@tanstack/react-router";
import { Layout, PageHeader } from "@/components/Layout";
import { GUIDE } from "@/lib/guide-content";

export const Route = createFileRoute("/guide")({
  head: () => ({
    meta: [
      { title: "How BQ Sqwad AI Works — Step-by-step Guide" },
      { name: "description", content: "Simple steps for every BQ Sqwad AI feature: chat, voice, Business AI, Assistant Designer, Organization AI and the live Studio." },
      { property: "og:title", content: "How BQ Sqwad AI Works" },
      { property: "og:description", content: "Step-by-step help for every feature of BQ Sqwad AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Guide,
});

function Guide() {
  return (
    <Layout>
      <PageHeader title="How it works" description="Step-by-step help for everything on BQ Sqwad AI." />
      <div className="mx-auto max-w-4xl space-y-10 px-4 pb-16">
        <nav className="flex flex-wrap gap-2">
          {GUIDE.map((s) => <a key={s.id} href={`#${s.id}`} className="rounded-full border border-border bg-card px-3 py-1 text-sm">{s.title}</a>)}
        </nav>
        {GUIDE.map((s) => (
          <section key={s.id} id={s.id} className="space-y-4 scroll-mt-20">
            <div><h2 className="text-2xl font-semibold">{s.title}</h2><p className="text-muted-foreground">{s.intro}</p></div>
            {s.entries.map((e) => (
              <article key={e.id} className="rounded-2xl border border-border bg-card p-5">
                <h3 className="font-semibold">{e.title}</h3>
                <p className="mb-3 text-xs text-muted-foreground">Where: {e.where}</p>
                <ol className="list-decimal space-y-1 pl-5 text-sm">{e.steps.map((st, i) => <li key={i}>{st}</li>)}</ol>
              </article>
            ))}
          </section>
        ))}
      </div>
    </Layout>
  );
}
