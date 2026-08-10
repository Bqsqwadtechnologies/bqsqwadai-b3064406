import { useEffect, useState } from "react";
import { Smartphone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { capability, describeDevice, detectDevice, type CapabilityKey } from "@/lib/device/capabilities";
import {
  clearActivity,
  readActivity,
  type DeviceActivityEntry,
} from "@/lib/device/activity-log";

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

export function DeviceActivityPanel() {
  const [entries, setEntries] = useState<DeviceActivityEntry[]>([]);
  const [device, setDevice] = useState<ReturnType<typeof detectDevice> | null>(null);

  useEffect(() => {
    setDevice(detectDevice());
    const sync = () => setEntries(readActivity());
    sync();
    window.addEventListener("bq:device-activity", sync);
    return () => window.removeEventListener("bq:device-activity", sync);
  }, []);

  return (
    <div className="panel space-y-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="size-4 text-neon" /> Phone assistant
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {device ? describeDevice(device) : "Checking this device…"} — what BQ Sqwad AI can
            actually do here. Anything marked unavailable is blocked by the phone, not faked.
          </p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {device &&
          MATRIX.map(({ key, label }) => {
            const cap = capability(key, device);
            return (
              <div key={key} className="rounded-lg border border-border/60 bg-card p-3">
                <p className="flex items-center justify-between gap-2 text-xs font-medium">
                  <span>{label}</span>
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
                {cap.note && <p className="mt-1 text-[11px] text-muted-foreground">{cap.note}</p>}
              </div>
            );
          })}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Device action history (this device only)
          </h3>
          {entries.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => clearActivity()}>
              <Trash2 className="mr-1 size-3.5" /> Clear
            </Button>
          )}
        </div>
        {entries.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No device actions yet. Try “turn on my flashlight” or “find the nearest pharmacy” in
            chat.
          </p>
        ) : (
          <ul className="space-y-1">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-3 py-2 text-xs"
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
        <p className="text-[11px] text-muted-foreground">
          Phone numbers, message text and coordinates are never saved in this history.
        </p>
      </div>
    </div>
  );
}