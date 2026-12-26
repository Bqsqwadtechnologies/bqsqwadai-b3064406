/**
 * Notification bell + history + search.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useVisibleInterval } from "@/hooks/use-visible-interval";
import { Bell, BellRing, Check, Loader2, Search, Settings2 } from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  listMyNotifications,
  markAllNotificationsSeen,
  markNotificationSeen,
  getMyNotificationPreferences,
  saveMyNotificationPreferences,
} from "@/lib/notifications.functions";
import { enableBackgroundPush, pushConfigured, pushSupported, loadPushKey } from "@/lib/push-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

type Row = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: string;
};

const KIND_LABEL: Record<string, string> = {
  chat: "Chat",
  image: "Image",
  video: "Video",
  "video-edit": "Video edit",
  file: "File",
  training: "Training",
  system: "System",
  team_invite: "Team invite",
  team_join: "Team",
  team_message: "Team chat",
  task: "Task",
  sales: "Sales",
  plan: "Plan",
  credits: "Credits",
  codron: "BQ-Codron",
};

function when(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  const mins = Math.round(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [, setPushKeyTick] = useState(0);
  useEffect(() => {
    void loadPushKey().then(() => setPushKeyTick((n) => n + 1));
  }, []);
  const [rows, setRows] = useState<Row[]>([]);
  const [query, setQuery] = useState("");
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [showPreferences, setShowPreferences] = useState(false);
  const [preferences, setPreferences] = useState({ inAppEnabled: true, pushEnabled: true, mutedKinds: [] as string[] });
  const [preferencesBusy, setPreferencesBusy] = useState(false);
  const [pushOn, setPushOn] = useState(
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission === "granted"
      : false,
  );
  const token = useCallback(async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) return null;
    return user.getIdToken();
  }, []);

  const load = useCallback(async () => {
    const idToken = await token();
    if (!idToken) return;
    setLoading(true);
    try {
      const res: any = await listMyNotifications({ data: { idToken } });
      setRows((res?.items ?? []) as Row[]);
      setUnread(Number(res?.unread ?? 0));
    } catch {
      /* offline */
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);
  // Every 3 minutes while the tab is visible; opening the bell always reloads.
  useVisibleInterval(load, 3 * 60_000);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        (KIND_LABEL[r.kind] ?? r.kind).toLowerCase().includes(q),
    );
  }, [rows, query]);

  const loadPreferences = useCallback(async () => {
    const idToken = await token();
    if (!idToken) return;
    try {
      const saved = await getMyNotificationPreferences({ data: { idToken } });
      setPreferences({
        inAppEnabled: saved.inAppEnabled !== false,
        pushEnabled: saved.pushEnabled !== false,
        mutedKinds: Array.isArray(saved.mutedKinds) ? saved.mutedKinds : [],
      });
    } catch {
      /* keep safe defaults while offline */
    }
  }, [token]);

  useEffect(() => {
    if (open) {
      void load();
      void loadPreferences();
    }
  }, [open, load, loadPreferences]);

  const savePreference = async (patch: Partial<typeof preferences>) => {
    const idToken = await token();
    if (!idToken) return;
    const previous = preferences;
    const next = { ...preferences, ...patch };
    setPreferences(next);
    setPreferencesBusy(true);
    try {
      const saved = await saveMyNotificationPreferences({ data: { idToken, ...next } });
      setPreferences({
        inAppEnabled: saved.inAppEnabled,
        pushEnabled: saved.pushEnabled,
        mutedKinds: saved.mutedKinds,
      });
    } catch {
      setPreferences(previous);
      setPushNote("Could not save notification preferences. Please try again.");
    } finally {
      setPreferencesBusy(false);
    }
  };

  const enablePush = async () => {
    const idToken = await token();
    if (!idToken) {
      setPushNote("Sign in to enable notifications.");
      return;
    }
    setPushBusy(true);
    try {
      const result = await enableBackgroundPush(idToken);
      setPushNote(result.message);
      setPushOn(result.status === "enabled");
    } finally {
      setPushBusy(false);
    }
  };

  const openRow = async (row: Row) => {
    setOpen(false);
    const idToken = await token();
    if (idToken && !row.read) {
      void markNotificationSeen({ data: { idToken, id: row.id } }).catch(() => undefined);
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, read: true } : r)));
      setUnread((n) => Math.max(0, n - 1));
    }
    // Admin-entered notification destinations can be external URLs.
    // Typed SPA navigation treats those as local routes; open a validated URL
    // through the browser so the configured destination is actually reached.
    const target = row.link || "/chat";
    try {
      const destination = new URL(target, window.location.origin);
      if (destination.protocol === "https:" || destination.origin === window.location.origin) {
        window.location.assign(destination.href);
      } else {
        window.location.assign("/chat");
      }
    } catch {
      window.location.assign("/chat");
    }
  };

  const markAll = async () => {
    const idToken = await token();
    if (!idToken) return;
    await markAllNotificationsSeen({ data: { idToken } }).catch(() => undefined);
    setRows((prev) => prev.map((r) => ({ ...r, read: true })));
    setUnread(0);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="relative" aria-label="Notifications">
          {unread > 0 ? <BellRing className="size-4" /> : <Bell className="size-4" />}
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          <div className="flex items-center gap-3">
            <button
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"
              onClick={() => setShowPreferences((value) => !value)}
              aria-expanded={showPreferences}
            >
              <Settings2 className="size-3" /> Preferences
            </button>
            {unread > 0 && (
            <button className="text-xs text-muted-foreground hover:underline" onClick={markAll}>
              Mark all read
            </button>
            )}
          </div>
        </div>

        {showPreferences && (
          <div className="space-y-3 border-b border-border/60 px-3 py-3">
            <p className="text-xs text-muted-foreground">Choose where BQ Sqwad AI can send account notifications.</p>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>In-app notification history</span>
              <input
                type="checkbox"
                checked={preferences.inAppEnabled}
                disabled={preferencesBusy}
                onChange={(event) => void savePreference({ inAppEnabled: event.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Push notifications</span>
              <input
                type="checkbox"
                checked={preferences.pushEnabled}
                disabled={preferencesBusy}
                onChange={(event) => void savePreference({ pushEnabled: event.target.checked })}
              />
            </label>
            <div className="space-y-1 border-t border-border/50 pt-2">
              <p className="text-xs font-medium">Mute notification categories</p>
              {(["chat", "image", "video", "video-edit", "file", "training", "system", "team_invite", "team_join", "team_message", "task", "sales", "plan", "credits"] as const).map((kind) => (
                <label key={kind} className="flex items-center justify-between gap-3 text-xs">
                  <span>{KIND_LABEL[kind] ?? kind}</span>
                  <input
                    type="checkbox"
                    checked={preferences.mutedKinds.includes(kind)}
                    disabled={preferencesBusy}
                    onChange={(event) => {
                      const mutedKinds = event.target.checked
                        ? [...preferences.mutedKinds, kind]
                        : preferences.mutedKinds.filter((item) => item !== kind);
                      void savePreference({ mutedKinds });
                    }}
                  />
                </label>
              ))}
            </div>
            {preferencesBusy && <p className="text-xs text-muted-foreground">Saving preferences…</p>}
          </div>
        )}

        <div className="border-b border-border/60 px-3 py-2">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notifications"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        {!pushOn && (
          <div className="border-b border-border/60 px-3 py-2">
            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              disabled={pushBusy || !pushSupported()}
              onClick={enablePush}
            >
              {pushBusy && <Loader2 className="mr-2 size-3 animate-spin" />}
              {pushSupported()
                ? pushConfigured()
                  ? "Enable push notifications"
                  : "Enable notifications"
                : "Push not supported here"}
            </Button>
            {pushNote && <p className="mt-2 text-xs text-muted-foreground">{pushNote}</p>}
          </div>
        )}
        {pushOn && (
          <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2 text-xs text-muted-foreground">
            <Check className="size-3" /> Background notifications are on for this device.
          </div>
        )}

        <div className="max-h-80 overflow-y-auto">
          {loading && rows.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">Loading…</p>
          )}
          {!loading && filtered.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              {query ? "No matches." : "No notifications yet."}
            </p>
          )}
          {filtered.map((row) => (
            <button
              key={row.id}
              onClick={() => void openRow(row)}
              className={`block w-full border-b border-border/40 px-3 py-2 text-left transition-colors hover:bg-muted/40 ${
                row.read ? "opacity-60" : ""
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                  {KIND_LABEL[row.kind] ?? row.kind}
                </span>
                <span className="ml-auto text-[10px] text-muted-foreground">
                  {when(row.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-sm font-medium">{row.title}</p>
              {row.body && <p className="text-xs text-muted-foreground">{row.body}</p>}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
