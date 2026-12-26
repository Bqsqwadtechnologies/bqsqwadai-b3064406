/**
 * BQ-Codron "Publish to the web" panel. Builds the workspace project and puts
 * it live at bqsqwadai.com/sites/<address>/. Same feature in the Android app.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  History,
  Loader2,
  Rocket,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_SITE_SEO, type SiteSeo } from "@/lib/codron-site-extras";
import { SiteErrorsPanel, SiteSeoPanel, SiteSharePanel, SiteVisitorsPanel } from "./SiteInsights";

export type PublishedSite = {
  slug: string;
  title: string;
  version: number;
  /** Version visitors see; lower than `version` after a rollback. */
  liveVersion?: number;
  history?: Array<{ version: number; publishedAt: string; files: number; bytes: number }>;
  seo?: SiteSeo;
  files: number;
  bytes: number;
  publishedAt: string;
  url: string;
};

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

const fmtBytes = (n: number) =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export function PublishPanel({
  act,
  canPublish = true,
  onAsk,
}: {
  act: Act;
  canPublish?: boolean;
  /** Sends a message to the workspace chat (used by "Ask BQ-Codron to fix"). */
  onAsk?: (prompt: string) => void;
}) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [site, setSite] = useState<PublishedSite | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"publish" | "unpublish" | "rollback" | null>(null);
  const [slug, setSlug] = useState("");
  const [folder, setFolder] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await act({ action: "site" });
      const s = (r.site as PublishedSite | null) ?? null;
      setSite(s);
      if (s) setSlug(s.slug);
    } catch {
      setSite(null);
    } finally {
      setLoading(false);
    }
  }, [act]);
  useEffect(() => {
    void load();
  }, [load]);

  const publish = async () => {
    setBusy("publish");
    setError(null);
    try {
      const r = await act({
        action: "publish",
        ...(slug.trim() ? { slug: slug.trim().toLowerCase() } : {}),
        ...(folder.trim() ? { folder: folder.trim() } : {}),
      });
      const s = r.site as PublishedSite;
      setSite(s);
      setSlug(s.slug);
      toast.success("Your site is live");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not publish. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const unpublish = async () => {
    if (!window.confirm("Take this site offline? You can publish it again at any time.")) return;
    setBusy("unpublish");
    try {
      await act({ action: "unpublish" });
      setSite(null);
      toast.success("Site taken offline");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not take the site offline.");
    } finally {
      setBusy(null);
    }
  };

  const rollback = async (version: number) => {
    if (
      !window.confirm(
        `Put version ${version} back live? Visitors will see it right away. You can switch back at any time.`,
      )
    )
      return;
    setBusy("rollback");
    try {
      const r = await act({ action: "site_rollback", version });
      setSite(r.site as PublishedSite);
      toast.success(`Version ${version} is live`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not switch versions. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const live = site ? (site.liveVersion ?? site.version) : 0;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 overflow-auto py-4">
      <div className="rounded-xl border border-border bg-gradient-to-br from-primary/10 via-background to-background p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-primary/15 p-2 text-primary">
            <Rocket className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold">Publish to the web</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              BQ-Codron builds your project for production and puts it live at a public web address.
              Works for websites, web apps, PWAs and browser games.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking publish status…
          </div>
        ) : site ? (
          <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span className="font-medium">Live</span>
              <Badge variant="secondary">v{live}</Badge>
              {live < site.version && (
                <Badge variant="outline" className="text-amber-600">
                  Earlier version (newest is v{site.version})
                </Badge>
              )}
              <span className="text-xs text-muted-foreground">
                {site.files} files · {fmtBytes(site.bytes)} ·{" "}
                {site.publishedAt ? new Date(site.publishedAt).toLocaleString() : ""}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <a
                href={site.url}
                target="_blank"
                rel="noreferrer"
                className="truncate font-mono text-sm text-primary underline"
              >
                {site.url}
              </a>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(site.url);
                  toast.success("Link copied");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
              <a href={site.url} target="_blank" rel="noreferrer">
                <Button size="sm" variant="outline">
                  <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open
                </Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="mt-4 text-sm text-muted-foreground">Not published yet.</div>
        )}
      </div>

      {site && <SiteSharePanel url={site.url} title={site.seo?.title || site.title} />}
      {site && <SiteVisitorsPanel act={act} refreshKey={refreshKey} />}
      {site && (
        <SiteErrorsPanel act={act} canFix={canPublish} onAsk={onAsk} refreshKey={refreshKey} />
      )}
      {site && (
        <SiteSeoPanel
          act={act}
          seo={site.seo ?? DEFAULT_SITE_SEO}
          canEdit={canPublish}
          onSaved={(seo) => {
            setSite({ ...site, seo });
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

      {site && (site.history?.length ?? 0) > 0 && (
        <div className="space-y-2 rounded-xl border border-border p-5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            <h4 className="text-sm font-semibold">Published versions</h4>
          </div>
          <p className="text-xs text-muted-foreground">
            Something went wrong after an update? Put an earlier version back live in one tap.
          </p>
          <ul className="divide-y divide-border">
            {site.history!.map((v) => (
              <li key={v.version} className="flex items-center gap-2 py-2 text-sm">
                <span className="font-medium">v{v.version}</span>
                {v.version === live && <Badge className="bg-emerald-600">Live</Badge>}
                <span className="flex-1 truncate text-xs text-muted-foreground">
                  {v.publishedAt ? new Date(v.publishedAt).toLocaleString() : ""} · {v.files} files
                  · {fmtBytes(v.bytes)}
                </span>
                {v.version !== live && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => void rollback(v.version)}
                  >
                    {busy === "rollback" ? (
                      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="mr-1 h-3.5 w-3.5" />
                    )}
                    Make live
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-border p-5">
        <label className="block text-sm font-medium">Web address</label>
        <div className="flex items-center gap-1 text-sm">
          <span className="shrink-0 text-muted-foreground">…/sites/</span>
          <Input
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
            placeholder="my-project (chosen for you if empty)"
            maxLength={40}
            className="font-mono"
          />
        </div>
        <label className="block text-sm font-medium">Project folder (optional)</label>
        <Input
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          placeholder="Found automatically, e.g. app or site"
          className="font-mono"
        />
        {error && (
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            {error}
          </pre>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void publish()} disabled={busy !== null}>
            {busy === "publish" ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Globe className="mr-1 h-4 w-4" />
            )}
            {busy === "publish" ? "Building and publishing…" : site ? "Publish update" : "Publish"}
          </Button>
          {site && (
            <Button variant="outline" onClick={() => void unpublish()} disabled={busy !== null}>
              <Trash2 className="mr-1 h-4 w-4" /> Unpublish
            </Button>
          )}
          <span className="text-xs text-muted-foreground">Up to 15 MB.</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Published pages run in a secure sandbox, separate from your BQ Sqwad AI account. For a
          custom domain or a server back end, ask the agent to deploy with your own hosting account.
        </p>
      </div>
    </div>
  );
}
