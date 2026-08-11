import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  BatteryCharging,
  Bell,
  Camera,
  Contact,
  Flashlight,
  Lock,
  MapPin,
  Mic,
  Phone,
  RefreshCw,
  Settings2,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Volume2,
  Wifi,
} from "lucide-react";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  capability,
  describeDevice,
  detectDevice,
  type CapabilityKey,
  type DeviceProfile,
} from "@/lib/device/capabilities";
import {
  installNativeBridge,
  isNativeShell,
  nativeCapabilities,
  nativePlatform,
  type NativeCapabilityReport,
  type NativeCapabilityState,
} from "@/lib/device/native";
import { executeIntent } from "@/lib/device/engine";

export const Route = createFileRoute("/device")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Device capabilities — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Exactly what BQ Sqwad AI can and cannot do on this device, with the permission each capability needs.",
      },
      { property: "og:title", content: "Device capabilities — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "An honest, device-specific report of every assistant capability.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DevicePage,
});

type Row = {
  key: CapabilityKey;
  /** Field name in the native Android capability report. */
  nativeKey: string;
  label: string;
  icon: typeof Flashlight;
  detail: string;
  /** Android settings area to open when the user must grant something. */
  settingsArea?: string;
};

const ROWS: Row[] = [
  {
    key: "flashlight",
    nativeKey: "torch",
    label: "Torch / flashlight",
    icon: Flashlight,
    detail: "Switch the rear LED on and off.",
    settingsArea: "app",
  },
  {
    key: "brightness",
    nativeKey: "systemBrightness",
    label: "Screen brightness",
    icon: Sun,
    detail: "Change the screen brightness. System-wide brightness needs the “Modify system settings” grant.",
    settingsArea: "display",
  },
  {
    key: "call",
    nativeKey: "call",
    label: "Hands-free calling",
    icon: Phone,
    detail: "Dial a number or a saved contact without typing it.",
    settingsArea: "app",
  },
  {
    key: "contacts",
    nativeKey: "contacts",
    label: "Contacts",
    icon: Contact,
    detail: "Resolve “call Mum” to the right saved number.",
    settingsArea: "app",
  },
  {
    key: "messages",
    nativeKey: "messages",
    label: "Text messages",
    icon: Share2,
    detail: "Prepare a message in your messaging app. Never sent silently.",
  },
  {
    key: "location",
    nativeKey: "location",
    label: "Location & nearby",
    icon: MapPin,
    detail: "Find where you are and search nearby places.",
    settingsArea: "location",
  },
  {
    key: "camera",
    nativeKey: "camera",
    label: "Camera",
    icon: Camera,
    detail: "Live Camera vision and photo capture.",
    settingsArea: "app",
  },
  {
    key: "camera",
    nativeKey: "microphone",
    label: "Microphone",
    icon: Mic,
    detail: "Voice AI, Live AI and dictation.",
    settingsArea: "app",
  },
  {
    key: "alarm",
    nativeKey: "alarm",
    label: "Alarms & timers",
    icon: Bell,
    detail: "Create a real alarm or timer in your clock app.",
  },
  {
    key: "apps",
    nativeKey: "apps",
    label: "Open apps",
    icon: Smartphone,
    detail: "Launch installed apps, or open their official link.",
  },
  {
    key: "settings",
    nativeKey: "settings",
    label: "Settings shortcuts",
    icon: Settings2,
    detail: "Jump straight to the right Android settings screen.",
  },
  {
    key: "share",
    nativeKey: "share",
    label: "Sharing to social apps",
    icon: Share2,
    detail: "Share through Android's official share sheet. No automation of other apps.",
  },
  {
    key: "brightness",
    nativeKey: "volume",
    label: "Volume",
    icon: Volume2,
    detail: "Set media volume. Do Not Disturb can block this.",
    settingsArea: "sound",
  },
  {
    key: "wifi",
    nativeKey: "wifi",
    label: "Wi-Fi",
    icon: Wifi,
    detail: "Android forbids apps from switching Wi-Fi. I can open Wi-Fi settings.",
    settingsArea: "wifi",
  },
  {
    key: "power",
    nativeKey: "screenLock",
    label: "Screen lock",
    icon: Lock,
    detail:
      "Needs device-administrator rights, which BQ Sqwad AI deliberately never requests.",
  },
  {
    key: "power",
    nativeKey: "power",
    label: "Power off",
    icon: BatteryCharging,
    detail: "No installed app may power off an Android phone.",
  },
];

const STATE_META: Record<
  NativeCapabilityState,
  { label: string; className: string }
> = {
  available: { label: "Available", className: "border-neon/40 bg-neon/10 text-neon" },
  permission_required: {
    label: "Permission required",
    className: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  },
  restricted: {
    label: "Restricted",
    className: "border-orange-400/40 bg-orange-400/10 text-orange-300",
  },
  not_supported: {
    label: "Not supported",
    className: "border-white/15 bg-white/5 text-muted-foreground",
  },
};

/** Web/PWA capability levels mapped onto the same four honest states. */
function webState(row: Row, device: DeviceProfile): NativeCapabilityState {
  const level = capability(row.key, device).level;
  if (level === "supported") return "available";
  if (level === "limited") return "restricted";
  return "not_supported";
}

function DevicePage() {
  const [device, setDevice] = useState<DeviceProfile | null>(null);
  const [report, setReport] = useState<NativeCapabilityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const native = isNativeShell();

  const refresh = useCallback(async () => {
    setLoading(true);
    installNativeBridge();
    setDevice(detectDevice());
    setReport(await nativeCapabilities());
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openSettings = (area?: string) => {
    void executeIntent({ type: "OPEN_SETTINGS", ...(area ? { area } : {}) });
  };

  return (
    <Layout>
      <RequireAuth>
        <div className="mx-auto w-full max-w-4xl px-4 py-10">
          <header className="mb-8">
            <p className="text-xs uppercase tracking-[0.2em] text-neon">Device assistant</p>
            <h1 className="mt-2 text-3xl font-semibold text-foreground sm:text-4xl">
              What BQ Sqwad AI can do on this device
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              This report comes from your device itself, not from a marketing list. Anything your
              phone or browser does not genuinely allow is shown as restricted or not supported —
              BQ Sqwad AI will never claim it did something it could not do.
            </p>
          </header>

          <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <Smartphone className="h-5 w-5 text-neon" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">
                {device ? describeDevice(device) : "Checking this device…"}
              </p>
              <p className="text-xs text-muted-foreground">
                {native
                  ? `Native ${nativePlatform() ?? "mobile"} app — full device bridge active${
                      typeof report?.model === "string" ? ` · ${report.model}` : ""
                    }`
                  : "Web / installed app — native-only capabilities are unavailable here"}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
              Re-check
            </Button>
          </div>

          {!native && (
            <div className="mb-6 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm text-amber-200/90">
              You are using the web version. Torch control, system brightness, volume, contacts and
              settings shortcuts are limited or blocked by the browser. The native Android app
              unlocks them through official Android APIs.
            </div>
          )}

          <ul className="space-y-3">
            {ROWS.map((row) => {
              const nativeValue = report?.[row.nativeKey];
              const state: NativeCapabilityState =
                native && typeof nativeValue === "string" && nativeValue in STATE_META
                  ? (nativeValue as NativeCapabilityState)
                  : device
                    ? webState(row, device)
                    : "not_supported";
              const meta = STATE_META[state];
              const Icon = row.icon;
              return (
                <li
                  key={`${row.key}-${row.nativeKey}`}
                  className="flex flex-wrap items-start gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4"
                >
                  <span className="mt-0.5 rounded-lg border border-white/10 bg-black/40 p-2">
                    <Icon className="h-4 w-4 text-neon" aria-hidden />
                  </span>
                  <div className="min-w-[12rem] flex-1">
                    <p className="text-sm font-medium text-foreground">{row.label}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {row.detail}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <Badge variant="outline" className={meta.className}>
                      {meta.label}
                    </Badge>
                    {state === "permission_required" && row.settingsArea && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-neon"
                        onClick={() => openSettings(row.settingsArea)}
                      >
                        <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                        Open settings
                      </Button>
                    )}
                    {state === "restricted" && row.settingsArea && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground"
                        onClick={() => openSettings(row.settingsArea)}
                      >
                        <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                        Do it in settings
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
            BQ Sqwad AI uses official Android APIs only. It never roots your phone, never bypasses
            Android security, never uses hidden APIs or accessibility automation, never records
            audio or tracks your location in the background, and never sends a message or places a
            sensitive call without you seeing it happen.
          </p>
        </div>
      </RequireAuth>
    </Layout>
  );
}
