/**
 * Runs a multi-step phone command honestly.
 *
 * Each action runs only after the previous one has reported its real outcome,
 * and if a step does not succeed the chain stops there and says exactly which
 * step failed — BQ Sqwad AI never reports a sequence as done when part of it did
 * not happen.
 */
import { useCallback, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { DeviceActionCard } from "@/components/device/DeviceActionCard";
import { summariseIntent, type DeviceActionResult, type DeviceIntent } from "@/lib/device/intents";

const OK: DeviceActionResult["status"][] = ["EXECUTED", "OPENED_SYSTEM_INTERFACE"];

export function DeviceActionSequence({ intents }: { intents: DeviceIntent[] }) {
  const [step, setStep] = useState(0);
  const [stopped, setStopped] = useState<{ index: number; message: string } | null>(null);

  const handleResult = useCallback(
    (index: number, result: DeviceActionResult) => {
      if (!OK.includes(result.status)) {
        setStopped({ index, message: result.message });
        return;
      }
      setStep((current) => (current === index ? index + 1 : current));
    },
    [],
  );

  const visible = intents.slice(0, Math.min(step + 1, intents.length));
  const done = !stopped && step >= intents.length;

  return (
    <div className="space-y-2">
      {intents.length > 1 && (
        <p className="text-xs text-muted-foreground">
          {intents.length} steps, one at a time — I only move on when a step actually works.
        </p>
      )}
      {visible.map((intent, index) => (
        <DeviceActionCard
          key={`${intent.type}-${index}`}
          intent={intent}
          autoRun
          onResult={(result) => handleResult(index, result)}
        />
      ))}
      {stopped && intents.length > 1 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/5 p-2 text-xs text-amber-300">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span>
            I stopped at step {stopped.index + 1} ({summariseIntent(intents[stopped.index]!)}), so
            the remaining {intents.length - stopped.index - 1} step
            {intents.length - stopped.index - 1 === 1 ? "" : "s"} did not run.
          </span>
        </p>
      )}
      {done && intents.length > 1 && (
        <p className="flex items-center gap-2 text-xs text-emerald-400">
          <CheckCircle2 className="size-3.5" /> All {intents.length} steps went through.
        </p>
      )}
    </div>
  );
}