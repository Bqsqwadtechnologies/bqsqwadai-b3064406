/**
 * Action lifecycle store.
 *
 * Every device action gets an ID and a persisted state, so an action that was
 * waiting for a permission (or was interrupted by the app closing) can be shown
 * again and safely retried when BQ Sqwad AI reopens. We deliberately do NOT
 * promise background execution: Android and iOS may suspend the app at any
 * time, so an unfinished action is simply restored as "pending", never reported
 * as completed.
 */
import type { DeviceIntent } from "./intents";

export type ActionState =
  | "pending_permission"
  | "authorized"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled"
  | "unsupported";

export type ActionRecord = {
  id: string;
  at: string;
  state: ActionState;
  label: string;
  intent: DeviceIntent;
  /** Last honest message reported for this action. */
  message?: string;
  /** Permission that blocked it, when state is pending_permission. */
  awaiting?: string;
};

const KEY = "bq.device.actions";
const MAX = 20;

function read(): ActionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as ActionRecord[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(records: ActionRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(records.slice(0, MAX)));
    window.dispatchEvent(new Event("bq:device-actions"));
  } catch {
    /* history is a convenience, never required for correctness */
  }
}

export function newActionId(): string {
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function saveAction(record: ActionRecord): void {
  write([record, ...read().filter((r) => r.id !== record.id)]);
}

export function updateAction(id: string, patch: Partial<ActionRecord>): void {
  write(read().map((record) => (record.id === id ? { ...record, ...patch } : record)));
}

export function readActions(): ActionRecord[] {
  return read();
}

/** Actions still waiting on something — restored when the app reopens. */
export function pendingActions(): ActionRecord[] {
  return read().filter(
    (record) => record.state === "pending_permission" || record.state === "processing",
  );
}

export function clearActions(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("bq:device-actions"));
}

/**
 * Anything left as "processing" when the app was closed cannot be trusted, so it
 * is demoted to failed rather than being reported as done.
 */
export function reconcileOnStartup(): void {
  const stale = read().filter((record) => record.state === "processing");
  if (stale.length === 0) return;
  write(
    read().map((record) =>
      record.state === "processing"
        ? {
            ...record,
            state: "failed",
            message:
              "The app closed before your phone confirmed this action, so I can't say it finished.",
          }
        : record,
    ),
  );
}
