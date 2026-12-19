import { useCallback, useEffect, useState } from "react";
import { useVisibleInterval } from "@/hooks/use-visible-interval";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  userAcknowledgeBroadcast,
  userBlockingBroadcasts,
} from "@/lib/admin-broadcast.functions";

type Item = { id: string; title: string; body: string; link: string; createdAt: string };

export function BlockingBroadcastGate() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const list = await userBlockingBroadcasts({ data: { idToken } });
      setItems(list);
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  // Every 5 minutes while the tab is visible (was every minute, even in background tabs).
  useVisibleInterval(load, 5 * 60_000);

  if (items.length === 0) return null;
  const top = items[0];

  const ack = async () => {
    setBusy(true);
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) return;
      const idToken = await user.getIdToken();
      await userAcknowledgeBroadcast({ data: { idToken, broadcastId: top.id } });
      setItems((prev) => prev.filter((x) => x.id !== top.id));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-background p-6 shadow-2xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Important notice</p>
        <h2 className="text-lg font-semibold">{top.title}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">{top.body}</p>
        <Button className="w-full" disabled={busy} onClick={() => void ack()}>
          {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
          I understand — continue
        </Button>
        {items.length > 1 && (
          <p className="text-center text-xs text-muted-foreground">
            {items.length - 1} more notice{items.length > 2 ? "s" : ""} after this
          </p>
        )}
      </div>
    </div>
  );
}
