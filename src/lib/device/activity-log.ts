/**
 * Device action history — kept on the device only.
 *
 * We store the action, its outcome and the time. We never store phone numbers,
 * message bodies or coordinates, so a shared phone cannot leak them.
 */
import type { DeviceActionStatus, DeviceIntentType } from "./intents";

const KEY = "bq.device.activity";
const MAX = 60;

export type DeviceActivityEntry = {
  id: string;
  at: string;
  intent: DeviceIntentType;
  label: string;
  status: DeviceActionStatus;
};

export function readActivity(): DeviceActivityEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as DeviceActivityEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function logActivity(entry: Omit<DeviceActivityEntry, "id" | "at">): void {
  if (typeof window === "undefined") return;
  const next: DeviceActivityEntry[] = [
    {
      ...entry,
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
    },
    ...readActivity(),
  ].slice(0, MAX);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("bq:device-activity"));
  } catch {
    /* storage full or blocked — history is a convenience, never required */
  }
}

export function clearActivity(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("bq:device-activity"));
}
