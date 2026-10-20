import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCheck, Mail, MessageSquareText, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { getFirebaseAuth } from "@/lib/firebase";
import { listAdminSupportInbox, updateAdminSupportInboxStatus, type SupportInboxItem } from "@/lib/support-inbox.functions";

type Filter = "all" | "new" | "contact" | "sales" | "feedback";

export function AdminSupportInbox() {
  const [items, setItems] = useState<SupportInboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) return;
    setLoading(true);
    try {
      const data = await listAdminSupportInbox({ data: { idToken: await user.getIdToken() } });
      setItems(data.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the support inbox.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const auth = getFirebaseAuth();
    const unsubscribe = auth.onAuthStateChanged((user) => { if (alive && user) void load(); });
    const onFocus = () => { if (document.visibilityState === "visible" && auth.currentUser) void load(); };
    // Keep the admin inbox fresh while it is open, without polling in a hidden tab.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && auth.currentUser) void load();
    }, 30_000);
    window.addEventListener("focus", onFocus);
    return () => { alive = false; unsubscribe(); window.removeEventListener("focus", onFocus); window.clearInterval(timer); };
  }, [load]);

  const visible = useMemo(() => items.filter((item) => {
    if (filter === "new") return item.status === "new";
    if (filter === "contact") return item.source === "contact";
    if (filter === "sales") return item.source === "sales" || item.source === "app-sales" || item.source === "enterprise-sales";
    if (filter === "feedback") return item.source === "message-feedback" || item.source === "ai-feedback";
    return true;
  }), [items, filter]);

  const changeStatus = async (item: SupportInboxItem, status: "seen" | "in-progress" | "resolved") => {
    const user = getFirebaseAuth().currentUser;
    if (!user) return;
    setBusy(item.id);
    try {
      await updateAdminSupportInboxStatus({ data: { idToken: await user.getIdToken(), id: item.id, source: item.source, status } });
      setItems((old) => old.map((row) => row.id === item.id && row.source === item.source ? { ...row, status } : row));
      toast.success("Inbox item updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this item.");
    } finally { setBusy(null); }
  };

  const counts = {
    all: items.length,
    new: items.filter((x) => x.status === "new").length,
    contact: items.filter((x) => x.source === "contact").length,
    sales: items.filter((x) => x.source === "sales" || x.source === "app-sales" || x.source === "enterprise-sales").length,
    feedback: items.filter((x) => x.source === "message-feedback" || x.source === "ai-feedback").length,
  };
  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All messages" }, { id: "new", label: "New" },
    { id: "contact", label: "Contact / complaints" }, { id: "sales", label: "Contact sales & enterprise" },
    { id: "feedback", label: "Thumbs & AI feedback" },
  ];

  return (
    <Section className="py-8">
      <div className="panel space-y-5 p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="mb-2 flex items-center gap-2 text-neon"><MessageSquareText className="size-5" /><span className="text-xs font-bold uppercase tracking-widest">Shared inbox</span></div>
            <h2 className="text-2xl font-bold">User messages & feedback</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Contact messages, complaints, sales enquiries and AI answer ratings from the website and connected app services.</p>
          </div>
          <Button variant="silver" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={`mr-2 size-4 ${loading ? "animate-spin" : ""}`} />Refresh</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {filters.map((f) => <button key={f.id} type="button" onClick={() => setFilter(f.id)} className={`rounded-xl border p-3 text-left transition ${filter === f.id ? "border-neon bg-neon/10" : "border-border hover:bg-muted/40"}`}><span className="block text-xs text-muted-foreground">{f.label}</span><span className="mt-1 block text-2xl font-bold">{counts[f.id]}</span></button>)}
        </div>
        {loading ? <div className="py-10 text-center"><Spinner className="mx-auto size-12" /><p className="mt-3 text-sm text-muted-foreground">Loading messages…</p></div> : visible.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No messages in this view yet.</div> : (
          <div className="space-y-3">
            {visible.map((item) => <article key={item.source + ":" + item.id} className="rounded-2xl border border-border/70 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-neon/10 px-2.5 py-1 text-xs font-semibold text-neon">{item.category}</span>
                    <span className={`rounded-full px-2.5 py-1 text-xs ${item.status === "resolved" ? "bg-emerald-500/10 text-emerald-600" : item.status === "new" ? "bg-amber-500/10 text-amber-600" : "bg-muted text-muted-foreground"}`}>{item.status}</span>
                    {item.sentiment && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">{["like","helpful","positive","up","thumbs_up"].includes(item.sentiment.toLowerCase()) ? <ThumbsUp className="size-3.5" /> : <ThumbsDown className="size-3.5" />}{item.sentiment}</span>}
                  </div>
                  <h3 className="mt-3 break-words font-semibold">{item.subject || "Message"}</h3>
                  {(item.name || item.email) && <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">{item.name}{item.name && item.email ? " · " : ""}{item.email && <><Mail className="size-3.5" />{item.email}</>}</p>}
                </div>
                <time className="text-xs text-muted-foreground">{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Date unavailable"}</time>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{item.message || (item.sentiment ? "User rated an AI answer." : "No message body was stored.")}</p>
              {item.uid && <p className="mt-2 text-xs text-muted-foreground">Account ID: {item.uid}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy === item.id || item.status === "seen"} onClick={() => void changeStatus(item, "seen")}>Mark seen</Button>
                <Button size="sm" variant="outline" disabled={busy === item.id || item.status === "in-progress"} onClick={() => void changeStatus(item, "in-progress")}>In progress</Button>
                <Button size="sm" variant="hero" disabled={busy === item.id || item.status === "resolved"} onClick={() => void changeStatus(item, "resolved")}><CheckCheck className="mr-1 size-4" />Resolve</Button>
              </div>
            </article>)}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Access is checked on the server using the support.tickets permission. Only the item status is changed; original message content is preserved.</p>
      </div>
    </Section>
  );
}
