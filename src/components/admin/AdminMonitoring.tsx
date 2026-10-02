/**
 * Admin → Monitoring & security.
 *
 * Shows only what really happened: deduplicated incidents from every layer,
 * suspicious security events with a recommended action, and the honest status
 * of each alert channel (in-app, email, background push).
 */
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BellRing, Loader2, RefreshCw, ShieldCheck, Siren } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  getMonitoringFeed,
  resolveIncidentEntry,
  sendTestAdminAlert,
} from "@/lib/monitoring.functions";
import { enableBackgroundPush, pushConfigured, pushSupported, loadPushKey } from "@/lib/push-client";

type Feed = Awaited<ReturnType<typeof getMonitoringFeed>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

const SEVERITY_CLASS: Record<string, string> = {
  critical: "text-destructive",
  error: "text-amber-400",
  warning: "text-muted-foreground",
};

export function AdminMonitoring() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [, setPushKeyTick] = useState(0);
  useEffect(() => { void loadPushKey().then(() => setPushKeyTick((n) => n + 1)); }, []);
  const [denied, setDenied] = useState<string | null>(null);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setFeed(await getMonitoringFeed({ data: { idToken: await token() } }));
      setDenied(null);
    } catch (error) {
      setDenied(error instanceof Error ? error.message : "Access denied");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (denied) {
    return (
      <Section className="py-8">
        <div className="panel p-6 text-sm text-muted-foreground">{denied}</div>
      </Section>
    );
  }

  const resolve = async (id: string) => {
    try {
      await resolveIncidentEntry({ data: { idToken: await token(), id } });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not resolve");
    }
  };

  const enablePush = async () => {
    setBusy(true);
    try {
      const result = await enableBackgroundPush(await token());
      setPushNote(result.message);
      if (result.status === "enabled") toast.success("This device is registered for alerts.");
      else toast.info(result.message);
    } catch (error) {
      setPushNote(error instanceof Error ? error.message : "Push could not be enabled.");
    } finally {
      setBusy(false);
    }
  };

  const testAlert = async () => {
    setBusy(true);
    try {
      const delivery = await sendTestAdminAlert({ data: { idToken: await token() } });
      setPushNote(
        `In-app: ${delivery.inApp ? "delivered" : "failed"} · Email: ${
          delivery.email ? "sent" : "not sent"
        } · Push: ${delivery.push.delivered}/${delivery.push.attempted} device(s)${
          delivery.push.note ? ` — ${delivery.push.note}` : ""
        }`,
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Test failed");
    } finally {
      setBusy(false);
    }
  };

  const incidents = feed?.incidents ?? [];
  const open = incidents.filter((entry) => !entry.resolved);

  return (
    <Section className="py-12">
      <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
        <Siren className="size-5 text-neon" /> Monitoring &amp; security
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Critical failures and suspicious activity across the app, backend, AI, payments, auth,
        notifications and device actions.
      </p>

      <div className="panel mb-6 space-y-3 p-4 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <BellRing className="size-4 text-neon" /> Alert channels
        </p>
        <ul className="space-y-1 text-xs text-muted-foreground">
          <li>In-app admin alerts: always on.</li>
          <li>Email to the administrator address: on for critical events.</li>
          <li>
            Background push:{" "}
            {!pushSupported()
              ? "not available in this browser."
              : !pushConfigured()
                ? "needs a web-push key for this project — alerts still arrive in-app and by email."
                : "available on this device."}
          </li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => void enablePush()}>
            Register this device
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void testAlert()}>
            Send test alert
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void load()}>
            <RefreshCw className="mr-1 size-3.5" /> Refresh
          </Button>
        </div>
        {pushNote && <p className="text-xs text-silver">{pushNote}</p>}
      </div>

      {loading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading monitoring data…
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="panel p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium">
            <AlertTriangle className="size-4 text-amber-400" /> Incidents ({open.length} open)
          </p>
          {open.length === 0 && !loading && (
            <p className="text-xs text-muted-foreground">
              No open incidents — every layer reported healthy on its last request.
            </p>
          )}
          <ul className="space-y-2">
            {open.slice(0, 40).map((entry) => (
              <li key={entry.id} className="rounded-lg border border-border/60 p-2 text-xs">
                <p className="flex items-center justify-between gap-2">
                  <span className={`font-semibold uppercase ${SEVERITY_CLASS[entry.severity]}`}>
                    {entry.severity} · {entry.source}
                  </span>
                  <span className="text-muted-foreground">×{entry.count}</span>
                </p>
                <p className="mt-1 text-silver">{entry.message}</p>
                {entry.context && <p className="mt-1 text-muted-foreground">{entry.context}</p>}
                <p className="mt-1 text-muted-foreground">Last seen {entry.lastSeen}</p>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-1 h-7 px-2"
                  onClick={() => void resolve(entry.id)}
                >
                  Mark resolved
                </Button>
              </li>
            ))}
          </ul>
        </div>

        <div className="panel p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="size-4 text-neon" /> Security events
          </p>
          {(feed?.security ?? []).length === 0 && !loading && (
            <p className="text-xs text-muted-foreground">No suspicious activity recorded.</p>
          )}
          <ul className="space-y-2">
            {(feed?.security ?? []).slice(0, 40).map((event) => (
              <li key={event.id} className="rounded-lg border border-border/60 p-2 text-xs">
                <p className={`font-semibold ${SEVERITY_CLASS[event.severity]}`}>{event.kind}</p>
                <p className="mt-1 text-silver">{event.subject}</p>
                <p className="text-muted-foreground">{event.detail}</p>
                <p className="mt-1 text-neon">Do: {event.recommendation}</p>
                <p className="text-muted-foreground">
                  {event.createdAt}
                  {event.ip ? ` · ${event.ip}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}
