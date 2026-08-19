import { useEffect, useState } from "react";
import { Megaphone, X } from "lucide-react";
import { listActiveAnnouncements } from "@/lib/admin.functions";

type Announcement = { id: string; title: string; body: string; level: string };

const TONE: Record<string, string> = {
  info: "border-neon/40 bg-neon/10 text-foreground",
  success: "border-emerald-500/40 bg-emerald-500/10 text-foreground",
  warning: "border-amber-500/40 bg-amber-500/10 text-foreground",
};

export function AnnouncementBanner() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("bq_dismissed_announcements") ?? "[]");
      if (Array.isArray(raw))
        setDismissed(raw.filter((id): id is string => typeof id === "string"));
    } catch {
      localStorage.removeItem("bq_dismissed_announcements");
    }
    void listActiveAnnouncements()
      .then((res) => setItems(res.announcements as Announcement[]))
      .catch(() => undefined);
  }, []);

  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    localStorage.setItem("bq_dismissed_announcements", JSON.stringify(next));
  };

  const visible = items.filter((a) => !dismissed.includes(a.id));
  if (visible.length === 0) return null;

  return (
    <div className="space-y-2 px-4 pt-3 sm:px-6">
      {visible.map((a) => (
        <div
          key={a.id}
          className={`mx-auto flex max-w-6xl items-start gap-4 rounded-xl border-2 p-4 text-base ${
            TONE[a.level] ?? TONE.info
          }`}
        >
          <Megaphone className="mt-1 size-6 shrink-0 text-neon" />
          <div className="flex-1 space-y-1">
            <p className="font-black text-lg text-white">{a.title}</p>
            <p className="text-base font-medium text-white/90">{a.body}</p>
          </div>
          <button
            type="button"
            aria-label="Dismiss announcement"
            className="flex size-10 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white transition-colors"
            onClick={() => dismiss(a.id)}
          >
            <X className="size-6" />
          </button>
        </div>
      ))}
    </div>
  );
}
