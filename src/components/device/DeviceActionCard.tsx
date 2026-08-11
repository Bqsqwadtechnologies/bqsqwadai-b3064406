/**
 * The user-facing surface of the Device Action Engine.
 *
 * It shows what the assistant intends to do, asks for confirmation when the
 * action is sensitive, then reports the *real* outcome — including honest
 * "I can't do that here" answers.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Flashlight,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeviceMap } from "@/components/device/DeviceMap";
import { capability, describeDevice, detectDevice } from "@/lib/device/capabilities";
import { canRunWithoutConfirmation, executeIntent, mapsUrl } from "@/lib/device/engine";
import { requestPermission } from "@/lib/device/permissions";
import {
  INTENT_SPECS,
  summariseIntent,
  type DeviceActionResult,
  type DeviceIntent,
} from "@/lib/device/intents";

const STATUS_STYLE: Record<string, { icon: typeof Info; className: string; label: string }> = {
  EXECUTED: { icon: CheckCircle2, className: "text-emerald-400", label: "Done" },
  OPENED_SYSTEM_INTERFACE: { icon: Info, className: "text-neon", label: "Opened on your phone" },
  REQUIRES_PERMISSION: {
    icon: ShieldAlert,
    className: "text-amber-400",
    label: "Permission needed",
  },
  NOT_SUPPORTED: { icon: Info, className: "text-muted-foreground", label: "Not possible here" },
  FAILED: { icon: XCircle, className: "text-destructive", label: "Didn't work" },
  CANCELLED: { icon: XCircle, className: "text-muted-foreground", label: "Cancelled" },
};

function IntentIcon({ intent }: { intent: DeviceIntent }) {
  if (intent.type.startsWith("FLASHLIGHT")) return <Flashlight className="size-4 text-neon" />;
  if (intent.type.startsWith("CALL")) return <Phone className="size-4 text-neon" />;
  if (intent.type === "GET_DIRECTIONS") return <Navigation className="size-4 text-neon" />;
  return <MapPin className="size-4 text-neon" />;
}

export function DeviceActionCard({
  intent,
  autoRun = false,
  onResult,
}: {
  intent: DeviceIntent;
  /** Skip the confirm step for non-sensitive intents recognised on-device. */
  autoRun?: boolean;
  onResult?: (result: DeviceActionResult) => void;
}) {
  const [result, setResult] = useState<DeviceActionResult | null>(null);
  const [running, setRunning] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const startedRef = useRef(false);
  const spec = INTENT_SPECS[intent.type];
  const device = detectDevice();
  const cap = capability(spec.capability, device);

  const execute = useCallback(async () => {
    setRunning(true);
    try {
      const outcome = await executeIntent(intent, device);
      setResult(outcome);
      onResult?.(outcome);
      if (outcome.navigationUrl?.startsWith("/")) {
        window.location.assign(outcome.navigationUrl);
      }
    } finally {
      setRunning(false);
    }
    // device/onResult are stable enough for one-shot execution
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent]);

  useEffect(() => {
    if (startedRef.current) return;
    // Confirmation is skipped only when the intent is safe, or the user turned
    // on Trusted Assistant mode for this class of action.
    if (autoRun && canRunWithoutConfirmation(intent)) {
      startedRef.current = true;
      void execute();
    }
  }, [autoRun, intent, execute]);

  /** Asks the OS for the missing permission, then retries the same action. */
  const grantAndRetry = useCallback(async () => {
    if (!spec.permission) return;
    setRetrying(true);
    try {
      await requestPermission(spec.permission);
      setResult(null);
      await execute();
    } finally {
      setRetrying(false);
    }
  }, [execute, spec.permission]);

  const cancel = () => {
    setResult({ status: "CANCELLED", message: "Okay, I didn't do it." });
  };

  const style = result ? STATUS_STYLE[result.status] : null;
  const StatusIcon = style?.icon ?? Info;

  return (
    <div className="w-full space-y-3 rounded-xl border border-neon/25 bg-neon/5 p-3 text-sm">
      <div className="flex items-start gap-2">
        <IntentIcon intent={intent} />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-silver">{summariseIntent(intent)}</p>
          <p className="text-xs text-muted-foreground">
            {describeDevice(device)}
            {cap.level === "limited" ? " · limited support" : ""}
          </p>
        </div>
      </div>

      {!result && !running && (
        <>
          {cap.note && cap.level !== "supported" ? (
            <p className="text-xs text-amber-300/90">{cap.note}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void execute()}>
              {intent.type.startsWith("CALL") ? "Call" : "Continue"}
            </Button>
            <Button size="sm" variant="ghost" onClick={cancel}>
              Cancel
            </Button>
          </div>
        </>
      )}

      {running && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Working on it…
        </p>
      )}

      {result && (
        <div className="space-y-3">
          <p className={`flex items-start gap-2 text-xs ${style?.className ?? ""}`}>
            <StatusIcon className="mt-0.5 size-3.5 shrink-0" />
            <span>
              <span className="font-semibold">{style?.label ?? result.status}: </span>
              <span className="text-silver">{result.message}</span>
            </span>
          </p>

          {(result.destination ?? result.coords) && (
            <DeviceMap
              lat={(result.destination ?? result.coords)!.lat}
              lon={(result.destination ?? result.coords)!.lon}
              label={result.destination?.name ?? "Your location"}
            />
          )}

          {result.route && (
            <p className="text-xs text-muted-foreground">
              {result.route.distanceKm} km · about {result.route.durationMin} min by car
            </p>
          )}

          {result.contactChoices && result.contactChoices.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {result.contactChoices.map((choice) => (
                <Button
                  key={`${choice.name}-${choice.number}`}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setResult(null);
                    void (async () => {
                      setRunning(true);
                      try {
                        const outcome = await executeIntent(
                          { type: "CALL_NUMBER", number: choice.number },
                          device,
                        );
                        setResult(outcome);
                        onResult?.(outcome);
                      } finally {
                        setRunning(false);
                      }
                    })();
                  }}
                >
                  <Phone className="mr-1 size-3" /> {choice.name}
                </Button>
              ))}
            </div>
          )}

          {result.places && result.places.length > 0 && (
            <ol className="space-y-2">
              {result.places.map((place) => (
                <li
                  key={`${place.name}-${place.lat}-${place.lon}`}
                  className="rounded-lg border border-border/60 bg-card p-2"
                >
                  <p className="flex items-center justify-between gap-2 text-xs font-medium text-silver">
                    <span className="truncate">{place.name}</span>
                    <span className="shrink-0 text-muted-foreground">{place.distanceKm} km</span>
                  </p>
                  {place.address && (
                    <p className="truncate text-[11px] text-muted-foreground">{place.address}</p>
                  )}
                  {place.openingHours && (
                    <p className="text-[11px] text-muted-foreground">Hours: {place.openingHours}</p>
                  )}
                  <a
                    href={mapsUrl(place.lat, place.lon, place.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-neon hover:underline"
                  >
                    <Navigation className="size-3" /> Directions
                  </a>
                </li>
              ))}
            </ol>
          )}

          {result.navigationUrl && !result.navigationUrl.startsWith("/") && (
            <a
              href={result.navigationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-neon hover:underline"
            >
              <Navigation className="size-3.5" /> Open in maps
            </a>
          )}

          {result.status === "CANCELLED" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setResult(null);
              }}
            >
              Try again
            </Button>
          )}

          {result.status === "REQUIRES_PERMISSION" && spec.permission && (
            <Button size="sm" disabled={retrying} onClick={() => void grantAndRetry()}>
              {retrying ? "Waiting for permission…" : "Allow and try again"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
