/**
 * Notification bell + history.
 *
 * Honest by design: the enable-push button reports exactly what happened
 * (enabled / blocked / unsupported / unconfigured / failed) instead of
 * pretending background push works. In-app history always works, so a user
 * whose browser cannot receive push still sees every finished AI task here.
 */
import { useCallback, useEffect, useState } from "react";
import { Bell, BellRing, Check, Loader2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  listMyNotifications,
  markAllNotificationsSeen,
  markNotificationSeen,
} from "@/lib/notifications.functions";
import { enableBackgroundPush, pushConfigured, pushSupported, loadPushKey } from "@/lib/push-client";
import { Button } from "@/components/ui/button";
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
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [, setPushKeyTick] = useState(0);
  useEffect(() => { void loadPushKey().then(() => setPushKeyTick((n) => n + 1)); }, []);
  const [rows, setRows] = useState<Row[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);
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
      /* offline or signed out — keep the last known list */
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 60_000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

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
    void navigate({ to: row.link || "/chat" });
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
          {unread > 0 && (
            <button className="text-xs text-muted-foreground hover:underline" onClick={markAll}>
              Mark all read
            </button>
          )}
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
          {!loading && rows.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              No notifications yet. Finished images, videos and training runs will appear here.
            </p>
          )}
          {rows.map((row) => (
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
