import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { getOnAir } from "@/lib/live-studio.functions";
import { Overlay } from "@/components/studio-live/StudioLive";
import type { LowerThirdStyle } from "@/lib/studio-schema";

/** Transparent on-air overlay for OBS browser sources and TV browsers. */
export const Route = createFileRoute("/studio-display/$orgId")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Studio display — BQ Sqwad AI" },
      { name: "description", content: "On-air overlay output for Organization AI Studio." },
      { property: "og:title", content: "Studio display — BQ Sqwad AI" },
      { property: "og:description", content: "On-air overlay output for Organization AI Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Display,
});

function Display() {
  const { orgId } = Route.useParams();
  const [item, setItem] = useState<{ title: string; text: string; style: LowerThirdStyle; at: number } | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const key = new URLSearchParams(window.location.search).get("key") ?? "";
    let stop = false;
    const tick = async () => {
      try {
        const r = await getOnAir({ data: { orgId, key } });
        if (stop) return;
        if (!r.ok) setBad(true); else setItem(r.item);
      } catch { /* keep last frame; retry */ }
    };
    void tick();
    const t = setInterval(tick, 1500);
    return () => { stop = true; clearInterval(t); };
  }, [orgId]);
  if (bad) return <p className="p-4 text-sm">Invalid display address.</p>;
  return <div className="fixed inset-0">{item && <Overlay key={item.at} cue={item} style={(item as { kind?: string }).kind === "verse" && item.text.length > 160 ? { ...item.style, position: "full" } : item.style} />}</div>;
}
