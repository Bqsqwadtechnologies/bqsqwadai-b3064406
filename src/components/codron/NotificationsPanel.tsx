/**
 * BQ-Codron "Notifications" tab: this workspace's notifications (finished or
 * paused tasks, sharing changes, publishes, teammates' work) with mark as
 * read, filters and per-workspace choices. Same tab in the Android app.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Bell, BellOff, CheckCheck, Loader2, RefreshCw, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import { codronSharing } from "@/lib/codron.functions";
import {
  CODRON_NOTIFY_TOPICS,
  CODRON_NOTIFY_TOPIC_DESCRIPTION,
  CODRON_NOTIFY_TOPIC_LABEL,
  defaultNotifyPrefs,
  type CodronNotifyPrefs,
  type CodronNotifyTopic,
} from "@/lib/codron-notify";

export type WorkspaceNotification = {
  id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
};

async function call(payload: Record<string, unknown>) {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in to use BQ-Codron.");
  return (await codronSharing({
    data: { idToken: await u.getIdToken(), ...payload } as never,
  })) as Record<string, unknown>;
}

function ago(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}

/** Unread count for the tab badge, refreshed every minute while the page is open. */
export function useWorkspaceUnread(workspaceId: string, paused = false) {
  const [unread, setUnread] = useState(0);
  const refresh = useCallback(async () => {
    try {
      const r = await call({ action: "notifications", workspaceId });
      setUnread(Number(r.unread ?? 0));
    } catch {
      /* the badge is optional */
    }
  }, [workspaceId]);
  useEffect(() => {
    if (paused) return;
    void refresh();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [refresh, paused]);
  return { unread, setUnread, refresh };
}

export function NotificationsPanel({
  workspaceId,
  onUnreadChange,
}: {
  workspaceId: string;
  onUnreadChange?: (n: number) => void;
}) {
  const [rows, setRows] = useState<WorkspaceNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<CodronNotifyPrefs>(defaultNotifyPrefs());
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, p] = await Promise.all([
        call({ action: "notifications", workspaceId }),
        call({ action: "notify_prefs", workspaceId }),
      ]);
      const items = (list.notifications as WorkspaceNotification[]) ?? [];
      setRows(items);
      onUnreadChange?.(items.filter((n) => !n.read).length);
      setPrefs((p.prefs as CodronNotifyPrefs) ?? defaultNotifyPrefs());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, onUnreadChange]);
  useEffect(() => {
    void load();
  }, [load]);

  const unread = rows.filter((n) => !n.read).length;
  const shown = useMemo(
    () => (filter === "unread" ? rows.filter((n) => !n.read) : rows),
    [rows, filter],
  );

  const markRead = async (ids?: string[]) => {
    setBusy(true);
    try {
      await call({ action: "notifications_read", workspaceId, ...(ids ? { ids } : {}) });
      const next = rows.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n));
      setRows(next);
      onUnreadChange?.(next.filter((n) => !n.read).length);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update notifications.");
    } finally {
      setBusy(false);
    }
  };

  const savePrefs = async (next: CodronNotifyPrefs) => {
    const before = prefs;
    setPrefs(next);
    setPrefsBusy(true);
    try {
      const r = await call({ action: "notify_prefs_set", workspaceId, prefs: next });
      setPrefs((r.prefs as CodronNotifyPrefs) ?? next);
    } catch (e) {
      setPrefs(before);
      toast.error(e instanceof Error ? e.message : "Could not save your choices.");
    } finally {
      setPrefsBusy(false);
    }
  };
  const setTopic = (topic: CodronNotifyTopic, on: boolean) =>
    void savePrefs({ ...prefs, topics: { ...prefs.topics, [topic]: on } });

  return (
    <div className="mx-auto w-full max-w-2xl space-y-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {prefs.muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          Notifications
          {unread > 0 && <Badge>{unread} new</Badge>}
        </h2>
        <div className="ml-auto flex flex-wrap gap-1">
          <Button
            size="sm"
            variant={filter === "all" ? "secondary" : "ghost"}
            onClick={() => setFilter("all")}
          >
            All
          </Button>
          <Button
            size="sm"
            variant={filter === "unread" ? "secondary" : "ghost"}
            onClick={() => setFilter("unread")}
          >
            Unread
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void markRead()}
            disabled={busy || unread === 0}
            title="Mark all as read"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span className="ml-1 hidden sm:inline">Mark all read</span>
          </Button>
          <Button size="sm" variant="outline" onClick={() => void load()} aria-label="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            size="sm"
            variant={showPrefs ? "secondary" : "outline"}
            onClick={() => setShowPrefs((v) => !v)}
            title="Choose what you're told about"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="ml-1 hidden sm:inline">Settings</span>
          </Button>
        </div>
      </div>

      {showPrefs && (
        <div className="space-y-3 rounded-xl border border-border p-3">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              <span className="font-medium">Mute this workspace</span>
              <span className="block text-xs text-muted-foreground">
                Stop every notification from this workspace. You can still open this tab.
              </span>
            </span>
            <Switch
              checked={prefs.muted}
              disabled={prefsBusy}
              onCheckedChange={(v) => void savePrefs({ ...prefs, muted: v })}
            />
          </label>
          {CODRON_NOTIFY_TOPICS.map((topic) => (
            <label
              key={topic}
              className={`flex items-center justify-between gap-3 text-sm ${prefs.muted ? "opacity-50" : ""}`}
            >
              <span>
                <span className="font-medium">{CODRON_NOTIFY_TOPIC_LABEL[topic]}</span>
                <span className="block text-xs text-muted-foreground">
                  {CODRON_NOTIFY_TOPIC_DESCRIPTION[topic]}
                </span>
              </span>
              <Switch
                checked={prefs.topics[topic]}
                disabled={prefsBusy || prefs.muted}
                onCheckedChange={(v) => setTopic(topic, v)}
              />
            </label>
          ))}
          <p className="text-xs text-muted-foreground">
            These choices are only for you and only for this workspace. Phone and browser alerts
            follow your main notification settings.
          </p>
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading notifications…
        </div>
      ) : error ? (
        <div className="rounded-xl border border-border p-4 text-sm">
          {error}{" "}
          <Button size="sm" variant="link" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          <Bell className="mx-auto mb-2 h-6 w-6" />
          {filter === "unread"
            ? "You're all caught up."
            : "No notifications yet. You'll hear here when BQ-Codron finishes a task, needs you, or when people change something in this workspace."}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {shown.map((n) => (
            <li key={n.id} className={`flex gap-3 p-3 ${n.read ? "" : "bg-primary/5"}`}>
              <span
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-primary"}`}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-medium">{n.title}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {ago(n.createdAt)}
                  </span>
                </div>
                {n.body && <p className="text-sm text-muted-foreground">{n.body}</p>}
              </div>
              {!n.read && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void markRead([n.id])}
                  disabled={busy}
                  title="Mark as read"
                  aria-label="Mark as read"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
