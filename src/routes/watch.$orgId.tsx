import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { getWatchPage } from "@/lib/live-studio.functions";

export const Route = createFileRoute("/watch/$orgId")({
  head: () => ({
    meta: [
      { title: "Watch live — BQ Sqwad AI" },
      { name: "description", content: "Watch this organization's live service." },
      { property: "og:title", content: "Watch live — BQ Sqwad AI" },
      { property: "og:description", content: "Watch this organization's live service." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Watch,
});

type W = Awaited<ReturnType<typeof getWatchPage>>;

function Watch() {
  const { orgId } = Route.useParams();
  const [w, setW] = useState<W | undefined>(undefined);
  useEffect(() => {
    const load = () => getWatchPage({ data: { orgId } }).then(setW).catch(() => setW(null));
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [orgId]);
  return (
    <Layout>
      <Section className="py-8">
        {w === undefined ? <p className="text-muted-foreground">Loading…</p> : !w ? (
          <p className="text-muted-foreground">This watch page is not available.</p>
        ) : (
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex items-center gap-3">
              {w.logoUrl && <img src={w.logoUrl} alt="" className="size-12 rounded-xl object-cover" />}
              <h1 className="text-2xl font-bold">{w.name}</h1>
            </div>
            {w.videoId ? (
              <div className="aspect-video overflow-hidden rounded-2xl bg-muted">
                <iframe title="Live service" className="size-full" src={`https://www.youtube.com/embed/${w.videoId}?autoplay=1`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">No live service right now. Check back soon.</div>
            )}
            <div className="flex flex-wrap gap-2">
              {w.channelId && <Button asChild variant="silver"><a href={`https://www.youtube.com/channel/${w.channelId}`} target="_blank" rel="noreferrer">YouTube channel</a></Button>}
              {w.givingUrl && <Button asChild variant="hero"><a href={w.givingUrl} target="_blank" rel="noreferrer">Give</a></Button>}
              {w.prayerUrl && <Button asChild variant="silver"><a href={w.prayerUrl} target="_blank" rel="noreferrer">Prayer request</a></Button>}
            </div>
          </div>
        )}
      </Section>
    </Layout>
  );
}
