import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  Download,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/sections/Section";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  cancelBusinessSubscription,
  listBusinessLibrary,
  readBusinessResource,
  setBusinessAutoRenew,
  toggleBusinessBookmark,
} from "@/lib/business.functions";
import { BUSINESS_CATEGORIES } from "@/lib/business-catalog";

type LibraryState = Awaited<ReturnType<typeof listBusinessLibrary>>;
type Resource = LibraryState["resources"][number];
type OpenResource = Awaited<ReturnType<typeof readBusinessResource>>["resource"];

export function BusinessLibrary({ onChanged }: { onChanged: () => void | Promise<void> }) {
  const [state, setState] = useState<LibraryState | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);
  const [open, setOpen] = useState<OpenResource | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const idToken = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Please log in again.");
    return current.getIdToken();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setState(await listBusinessLibrary({ data: { idToken: await idToken() } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the library.");
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (state?.resources ?? []).filter((r) => {
      if (category !== "all" && r.category !== category) return false;
      if (onlyBookmarks && !(state?.bookmarks ?? []).includes(r.id)) return false;
      if (!term) return true;
      return (
        r.title.toLowerCase().includes(term) ||
        r.summary.toLowerCase().includes(term) ||
        r.tags.some((tag) => tag.toLowerCase().includes(term))
      );
    });
  }, [state, query, category, onlyBookmarks]);

  const openResource = async (resource: Resource) => {
    if (resource.locked) {
      toast.error("Upgrade your Business plan to open this resource.");
      return;
    }
    setOpening(resource.id);
    try {
      const result = await readBusinessResource({
        data: { idToken: await idToken(), id: resource.id },
      });
      setOpen(result.resource);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open that resource.");
    } finally {
      setOpening(null);
    }
  };

  const bookmark = async (id: string) => {
    try {
      const result = await toggleBusinessBookmark({ data: { idToken: await idToken(), id } });
      setState((prev) => (prev ? { ...prev, bookmarks: result.bookmarks } : prev));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update bookmarks.");
    }
  };

  const download = (resource: OpenResource) => {
    const blob = new Blob([resource.body], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = resource.downloadName || `${resource.id}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const toggleRenew = async (enabled: boolean) => {
    setWorking(true);
    try {
      await setBusinessAutoRenew({ data: { idToken: await idToken(), enabled } });
      toast.success(enabled ? "Automatic renewal is on." : "Automatic renewal is off.");
      await load();
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update renewal.");
    } finally {
      setWorking(false);
    }
  };

  const cancel = async () => {
    setWorking(true);
    try {
      await cancelBusinessSubscription({ data: { idToken: await idToken() } });
      toast.success("Subscription cancelled. Access continues until the end of your period.");
      await load();
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel.");
    } finally {
      setWorking(false);
    }
  };

  const access = state?.access;

  if (open) {
    return (
      <Section className="pt-0">
        <Button variant="ghost" size="sm" onClick={() => setOpen(null)} className="mb-4">
          <ArrowLeft className="mr-2 size-4" />
          Back to library
        </Button>
        <article className="rounded-2xl border border-border/60 bg-card/50 p-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="text-[11px]">
              {BUSINESS_CATEGORIES.find((c) => c.id === open.category)?.label ?? open.category}
            </Badge>
            <span className="text-xs text-muted-foreground">{open.readMinutes} min read</span>
          </div>
          <h1 className="mt-3 text-2xl font-semibold sm:text-3xl">{open.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{open.summary}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="silver" size="sm" onClick={() => download(open)}>
              <Download className="mr-2 size-4" />
              Download
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void bookmark(open.id)}>
              {(state?.bookmarks ?? []).includes(open.id) ? (
                <BookmarkCheck className="mr-2 size-4 text-neon" />
              ) : (
                <BookmarkPlus className="mr-2 size-4" />
              )}
              Bookmark
            </Button>
          </div>
          <div className="mt-6 space-y-3 text-sm leading-relaxed">
            {open.body.split("\n").map((line, index) => {
              if (line.startsWith("### ")) {
                return (
                  <h3 key={index} className="pt-2 text-base font-semibold">
                    {line.slice(4)}
                  </h3>
                );
              }
              if (line.startsWith("## ")) {
                return (
                  <h2 key={index} className="pt-3 text-lg font-semibold">
                    {line.slice(3)}
                  </h2>
                );
              }
              if (line.startsWith("# ")) {
                return (
                  <h2 key={index} className="pt-2 text-xl font-semibold">
                    {line.slice(2)}
                  </h2>
                );
              }
              if (line.startsWith("- ")) {
                return (
                  <p key={index} className="pl-4 text-muted-foreground">
                    • {line.slice(2)}
                  </p>
                );
              }
              if (!line.trim()) return <div key={index} className="h-1" />;
              return (
                <p key={index} className="text-muted-foreground">
                  {line}
                </p>
              );
            })}
          </div>
        </article>
      </Section>
    );
  }

  return (
    <>
      <Section className="pt-0">
        <div className="flex flex-col gap-4 rounded-2xl border border-primary/30 bg-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-neon" />
              <p className="text-sm font-semibold">
                {access?.tierName ?? "Business Plan"}
                {access?.status === "trialing" ? " · free trial" : ""}
              </p>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {access?.cycle === "yearly" ? "Annual billing" : "Monthly billing"} ·{" "}
              {access?.daysLeft ?? 0} days left ·{" "}
              {access?.autoRenew ? "renews automatically" : "renewal off"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="silver"
              size="sm"
              disabled={working}
              onClick={() => void toggleRenew(!(access?.autoRenew ?? false))}
            >
              {access?.autoRenew ? "Turn off auto-renew" : "Turn on auto-renew"}
            </Button>
            <Button variant="ghost" size="sm" disabled={working} onClick={() => void cancel()}>
              Cancel subscription
            </Button>
          </div>
        </div>
      </Section>

      <Section
        title="Business resource library"
        description="Plans, strategies, financial templates, marketing playbooks and downloadable resources."
        className="pt-0"
      >
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search plans, strategies, templates…"
              className="pl-9"
            />
          </div>
          <Button
            variant={onlyBookmarks ? "hero" : "silver"}
            size="sm"
            onClick={() => setOnlyBookmarks((v) => !v)}
          >
            <BookmarkCheck className="mr-2 size-4" />
            Bookmarks ({(state?.bookmarks ?? []).length})
          </Button>
        </div>

        <div className="mb-5 flex flex-wrap gap-1.5">
          {[{ id: "all", label: "All" }, ...BUSINESS_CATEGORIES].map((option) => (
            <button
              key={option.id}
              onClick={() => setCategory(option.id)}
              className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                category === option.id
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div
                key={index}
                className="h-40 animate-pulse rounded-2xl border border-border/50 bg-card/40"
              />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((resource) => (
              <div
                key={resource.id}
                className="flex flex-col rounded-2xl border border-border/60 bg-card/50 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <Badge variant="secondary" className="text-[10px]">
                    {BUSINESS_CATEGORIES.find((c) => c.id === resource.category)?.label ??
                      resource.category}
                  </Badge>
                  <button
                    aria-label="Bookmark"
                    onClick={() => void bookmark(resource.id)}
                    className="text-muted-foreground transition-colors hover:text-neon"
                  >
                    {(state?.bookmarks ?? []).includes(resource.id) ? (
                      <BookmarkCheck className="size-4 text-neon" />
                    ) : (
                      <BookmarkPlus className="size-4" />
                    )}
                  </button>
                </div>
                <h3 className="mt-3 text-sm font-semibold">{resource.title}</h3>
                <p className="mt-1 flex-1 text-xs text-muted-foreground">{resource.summary}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {resource.readMinutes} min read
                  </span>
                  <Button
                    variant={resource.locked ? "ghost" : "silver"}
                    size="sm"
                    disabled={opening === resource.id}
                    onClick={() => void openResource(resource)}
                  >
                    {opening === resource.id ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : resource.locked ? (
                      <Lock className="mr-2 size-4" />
                    ) : null}
                    {resource.locked ? "Upgrade" : "Open"}
                  </Button>
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <p className="col-span-full rounded-2xl border border-border/60 p-10 text-center text-sm text-muted-foreground">
                Nothing matches that search yet.
              </p>
            )}
          </div>
        )}
      </Section>
    </>
  );
}