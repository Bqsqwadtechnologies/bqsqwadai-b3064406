/**
 * Published-site insights under the Publish tab (same on the Android app):
 * A8 share sheet, A34 visitor counts, A35 search & sharing settings and
 * A33 visitor error reports with "Ask BQ-Codron to fix".
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, BarChart3, Bug, Loader2, Search, Share2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  errorFixPrompt,
  shareTargets,
  type SiteErrorReport,
  type SiteSeo,
  type StatsSummary,
} from "@/lib/codron-site-extras";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

export function SiteSharePanel({ url, title }: { url: string; title: string }) {
  const canNative = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="space-y-2 rounded-xl border border-border p-5">
      <div className="flex items-center gap-2">
        <Share2 className="h-4 w-4 text-muted-foreground" />
        <h4 className="text-sm font-semibold">Share your site</h4>
      </div>
      <p className="text-xs text-muted-foreground">
        Anyone with the link can view the site. They can't see or change your code.
      </p>
      <div className="flex flex-wrap gap-2">
        {canNative && (
          <Button
            size="sm"
            onClick={() => void navigator.share({ title, url }).catch(() => undefined)}
          >
            <Share2 className="mr-1 h-3.5 w-3.5" /> Share…
          </Button>
        )}
        {shareTargets(url, title).map((t) => (
          <a key={t.id} href={t.url} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline">
              {t.label}
            </Button>
          </a>
        ))}
      </div>
    </div>
  );
}

export function SiteVisitorsPanel({ act, refreshKey }: { act: Act; refreshKey: number }) {
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const load = useCallback(async () => {
    setState("loading");
    try {
      setStats((await act({ action: "site_stats" })).stats as StatsSummary);
      setState("ready");
    } catch {
      setState("error");
    }
  }, [act]);
  useEffect(() => {
    void load();
  }, [load, refreshKey]);
  const max = Math.max(1, ...(stats?.series.map((s) => s.views) ?? [1]));
  return (
    <div className="space-y-3 rounded-xl border border-border p-5">
      <div className="flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-muted-foreground" />
        <h4 className="flex-1 text-sm font-semibold">Visitors</h4>
        <Button size="sm" variant="ghost" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      {state === "loading" && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading visitors…
        </div>
      )}
      {state === "error" && (
        <p className="text-sm text-muted-foreground">Couldn't load visitor numbers. Try again.</p>
      )}
      {state === "ready" && stats && (
        <>
          <div className="grid grid-cols-4 gap-2 text-center">
            {(
              [
                ["Today", stats.today],
                ["7 days", stats.last7],
                ["30 days", stats.last30],
                ["All time", stats.total],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="rounded-lg bg-muted/50 p-2">
                <div className="text-lg font-semibold">{n.toLocaleString()}</div>
                <div className="text-[11px] text-muted-foreground">{label}</div>
              </div>
            ))}
          </div>
          <div className="flex h-20 items-end gap-[2px]" aria-label="Page views over the last 30 days">
            {stats.series.map((s) => (
              <div
                key={s.day}
                title={`${s.day}: ${s.views} views`}
                className="flex-1 rounded-t bg-primary/70"
                style={{ height: `${Math.max(3, (s.views / max) * 100)}%`, opacity: s.views ? 1 : 0.25 }}
              />
            ))}
          </div>
          {stats.topReferrers.length > 0 ? (
            <div className="text-xs text-muted-foreground">
              Top sources:{" "}
              {stats.topReferrers.map((r) => `${r.host} (${r.views})`).join(" · ")}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground">
              Page views only — no names, addresses or other personal data are kept.
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function SiteSeoPanel({
  act,
  seo,
  canEdit,
  onSaved,
}: {
  act: Act;
  seo: SiteSeo;
  canEdit: boolean;
  onSaved: (seo: SiteSeo) => void;
}) {
  const [form, setForm] = useState<SiteSeo>(seo);
  const [busy, setBusy] = useState(false);
  useEffect(() => setForm(seo), [seo]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await act({ action: "site_seo_set", seo: form });
      onSaved(((r.site as { seo: SiteSeo }) ?? { seo: form }).seo);
      toast.success("Saved. Visitors see it on their next visit.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 rounded-xl border border-border p-5">
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <h4 className="text-sm font-semibold">Search and sharing</h4>
      </div>
      <p className="text-xs text-muted-foreground">
        How your site looks in search results and when its link is shared. Applies right away, no
        new publish needed.
      </p>
      <Input
        value={form.title}
        disabled={!canEdit}
        maxLength={70}
        placeholder="Page title"
        onChange={(e) => setForm({ ...form, title: e.target.value })}
      />
      <Textarea
        value={form.description}
        disabled={!canEdit}
        maxLength={160}
        rows={2}
        placeholder="Short description (up to 160 characters)"
        onChange={(e) => setForm({ ...form, description: e.target.value })}
      />
      <Input
        value={form.imageUrl}
        disabled={!canEdit}
        maxLength={500}
        placeholder="Share image: a file in your site (e.g. og.png) or an https link"
        onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
      />
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>Hide from search engines</span>
        <Switch
          checked={form.hidden}
          disabled={!canEdit}
          onCheckedChange={(v) => setForm({ ...form, hidden: v })}
        />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>Send visitor errors to this workspace</span>
        <Switch
          checked={form.errorReports}
          disabled={!canEdit}
          onCheckedChange={(v) => setForm({ ...form, errorReports: v })}
        />
      </label>
      {/* Preview of the shared link card */}
      <div className="rounded-lg border border-border bg-muted/30 p-3">
        <div className="truncate text-sm font-medium text-primary">
          {form.title || "Your page title"}
        </div>
        <div className="line-clamp-2 text-xs text-muted-foreground">
          {form.description || "Your description shows here in search results and link previews."}
        </div>
      </div>
      {canEdit && (
        <Button size="sm" onClick={() => void save()} disabled={busy}>
          {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />} Save
        </Button>
      )}
    </div>
  );
}

export function SiteErrorsPanel({
  act,
  canFix,
  onAsk,
  refreshKey,
}: {
  act: Act;
  canFix: boolean;
  onAsk?: (prompt: string) => void;
  refreshKey: number;
}) {
  const [errors, setErrors] = useState<SiteErrorReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setErrors(((await act({ action: "site_errors" })).errors as SiteErrorReport[]) ?? []);
    } catch {
      setFailed(true);
    }
  }, [act]);
  useEffect(() => {
    void load();
  }, [load, refreshKey]);
  const clear = async () => {
    if (!window.confirm("Clear all visitor error reports?")) return;
    try {
      await act({ action: "site_errors_clear" });
      setErrors([]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't clear the reports.");
    }
  };
  return (
    <div className="space-y-3 rounded-xl border border-border p-5">
      <div className="flex items-center gap-2">
        <Bug className="h-4 w-4 text-muted-foreground" />
        <h4 className="flex-1 text-sm font-semibold">Visitor errors</h4>
        <Button size="sm" variant="ghost" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      {failed && <p className="text-sm text-muted-foreground">Couldn't load reports. Try again.</p>}
      {!failed && errors === null && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      )}
      {errors && errors.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No errors reported. When a visitor's browser hits a problem on your site, it shows up here.
        </p>
      )}
      {errors && errors.length > 0 && (
        <>
          <ul className="space-y-2">
            {errors.slice(0, 15).map((e, i) => (
              <li key={i} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-medium">{e.message}</div>
                    <div className="text-muted-foreground">
                      {e.source ? `${e.source}${e.line ? `:${e.line}` : ""} · ` : ""}
                      {e.page} · seen {e.count}× ·{" "}
                      {e.lastAt ? new Date(e.lastAt).toLocaleString() : ""}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {canFix && onAsk && (
              <Button size="sm" onClick={() => onAsk(errorFixPrompt(errors))}>
                <Sparkles className="mr-1 h-3.5 w-3.5" /> Ask BQ-Codron to fix
              </Button>
            )}
            {canFix && (
              <Button size="sm" variant="outline" onClick={() => void clear()}>
                Clear
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
