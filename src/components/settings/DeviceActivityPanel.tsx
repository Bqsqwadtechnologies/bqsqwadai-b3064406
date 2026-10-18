import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  capability,
  describeDevice,
  detectDevice,
  type CapabilityKey,
} from "@/lib/device/capabilities";
import { readTrust, writeTrust, type TrustSettings } from "@/lib/device/trust";
import {
  permissionLedger,
  type PermissionKey,
  type PermissionState,
} from "@/lib/device/permissions";
import { pendingActions, reconcileOnStartup, type ActionRecord } from "@/lib/device/action-store";
import { clearActivity, readActivity, type DeviceActivityEntry } from "@/lib/device/activity-log";

const MATRIX: Array<{ key: CapabilityKey; label: string }> = [
  { key: "flashlight", label: "Torch / flashlight" },
  { key: "brightness", label: "Screen brightness" },
  { key: "call", label: "Phone calls" },
  { key: "contacts", label: "Contacts" },
  { key: "messages", label: "Text messages" },
  { key: "location", label: "Location" },
  { key: "maps", label: "Maps & directions" },
  { key: "camera", label: "Camera" },
  { key: "settings", label: "System settings" },
];

const LEVEL_LABEL = {
  supported: "Supported",
  limited: "Limited",
  unsupported: "Not available",
} as const;

const PERMISSION_LABEL: Record<PermissionKey, string> = {
  camera: "Camera",
  location: "Location",
  contacts: "Contacts",
  microphone: "Microphone",
  notifications: "Notifications",
  phone: "Phone calls",
  sms: "Messages",
  settings: "System settings",
};

const PERMISSION_STATE_LABEL: Record<PermissionState, string> = {
  granted: "Allowed",
  denied: "Blocked",
  prompt: "Will ask",
  unsupported: "Not available",
};

export function DeviceActivityPanel() {
  const [entries, setEntries] = useState<DeviceActivityEntry[]>([]);
  const [device, setDevice] = useState<ReturnType<typeof detectDevice> | null>(null);
  const [trust, setTrust] = useState<TrustSettings>({ directActions: false, directCalls: false });
  const [permissions, setPermissions] = useState<
    Array<{ key: PermissionKey; state: PermissionState }>
  >([]);
  const [pending, setPending] = useState<ActionRecord[]>([]);

  useEffect(() => {
    setDevice(detectDevice());
    setTrust(readTrust());
    reconcileOnStartup();
    const sync = () => setEntries(readActivity());
    const syncMeta = () => {
      setPermissions(permissionLedger().map(({ key, state }) => ({ key, state })));
      setPending(pendingActions());
    };
    sync();
    syncMeta();
    window.addEventListener("bq:device-activity", sync);
    window.addEventListener("bq:device-permissions", syncMeta);
    return () => {
      window.removeEventListener("bq:device-activity", sync);
      window.removeEventListener("bq:device-permissions", syncMeta);
    };
  }, []);

  const toggleTrust = (patch: Partial<TrustSettings>) => setTrust(writeTrust(patch));

  return (
    <div className="panel space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-foreground">
            <Smartphone className="size-8 text-neon" /> Phone Assistant
          </h2>
          <p className="mt-3 text-lg text-muted-foreground leading-relaxed">
            {device ? describeDevice(device) : "Checking this device…"} — view verified device actions and phone permissions.
          </p>

        </div>
        <Button asChild variant="outline" size="xl" className="shrink-0 h-12 px-6">
          <Link to="/device">Full report</Link>
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {device &&
          MATRIX.map(({ key, label }) => {
            const cap = capability(key, device);
            return (
              <div key={key} className="rounded-lg border border-border/60 bg-card p-4">
                <p className="flex items-center justify-between gap-2 text-base font-bold">
                  <span className="text-white">{label}</span>

                  <span
                    className={
                      cap.level === "supported"
                        ? "text-emerald-400"
                        : cap.level === "limited"
                          ? "text-amber-400"
                          : "text-muted-foreground"
                    }
                  >
                    {LEVEL_LABEL[cap.level]}
                  </span>
                </p>
                {cap.note && <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{cap.note}</p>}
              </div>
            );
          })}
      </div>

      <div className="space-y-4 rounded-lg border border-neon/25 bg-neon/5 p-6">
        <h3 className="flex items-center gap-2 text-lg font-bold">
          <ShieldCheck className="size-5 text-neon" /> Trusted Assistant
        </h3>

        <label className="flex items-start justify-between gap-6 py-2">
          <div className="space-y-1">
            <p className="text-lg font-semibold leading-none">Direct actions</p>
            <p className="text-base text-muted-foreground leading-relaxed">
              Run low-risk actions — torch, maps, location, opening an app — straight away, with no
              extra confirmation tap. Your phone still asks for any permission it needs.
            </p>
          </div>

          <Switch
            checked={trust.directActions}
            onCheckedChange={(value) => toggleTrust({ directActions: value })}
            className="scale-110"
          />
        </label>
        <label className="flex items-start justify-between gap-6 py-2">
          <div className="space-y-1">
            <p className="text-lg font-semibold leading-none">Direct calls and messages</p>
            <p className="text-base text-muted-foreground leading-relaxed">
              Skip the confirmation for calls and texts too. These reach other people and can cost
              money, so it stays off unless you turn it on.
            </p>
          </div>

          <Switch
            checked={trust.directCalls}
            disabled={!trust.directActions}
            onCheckedChange={(value) => toggleTrust({ directCalls: value })}
            className="scale-110"
          />
        </label>

      </div>

      {permissions.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-base font-bold uppercase tracking-wider text-white/70 mb-4">
            Permissions your phone has reported
          </h3>

          <div className="grid gap-2 sm:grid-cols-2">
            {permissions.map(({ key, state }) => (
              <p
                key={key}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-4 py-3 text-base"
              >
                <span>{PERMISSION_LABEL[key]}</span>
                <span
                  className={
                    state === "granted"
                      ? "text-emerald-400"
                      : state === "denied"
                        ? "text-destructive"
                        : "text-muted-foreground"
                  }
                >
                  {PERMISSION_STATE_LABEL[state]}
                </span>
              </p>
            ))}
          </div>
          <p className="text-base text-muted-foreground mt-2">

            Only your phone can change these. BQ Sqwad AI just remembers what it was told.
          </p>
        </div>
      )}

      {pending.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4">
            Waiting to finish
          </h3>

          <ul className="space-y-1">
            {pending.map((action) => (
              <li
                key={action.id}
                className="rounded-lg border border-amber-400/30 bg-amber-400/5 px-4 py-3 text-base"
              >
                <span className="font-medium">{action.label}</span>
                <span className="block text-sm text-muted-foreground">
                  {action.awaiting
                    ? `Waiting for ${PERMISSION_LABEL[action.awaiting as PermissionKey] ?? action.awaiting} access — ask me again and I'll pick it up.`
                    : "Interrupted before it finished. Ask again to retry."}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold uppercase tracking-wider text-white/70">
            Device action history (this device only)
          </h3>

          {entries.length > 0 && (
            <Button size="xl" variant="ghost" onClick={() => clearActivity()} className="h-12 px-6">
              <Trash2 className="mr-1 size-3.5" /> Clear
            </Button>
          )}
        </div>
        {entries.length === 0 ? (
          <p className="text-base text-muted-foreground leading-relaxed">
            No device actions yet. Try “turn on my flashlight” or “find the nearest pharmacy” in
            chat.
          </p>
        ) : (
          <ul className="space-y-1">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-4 py-3 text-base"
              >

                <span className="truncate">
                  <span className="text-muted-foreground">
                    {new Date(entry.at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    —{" "}
                  </span>
                  {entry.label}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {entry.status.replace(/_/g, " ").toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-base text-muted-foreground mt-4 italic">
          Phone numbers, message text and coordinates are never saved in this history.
        </p>
      </div>
    </div>
  );
}
