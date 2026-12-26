/**
 * A15 — idle auto-pause notice. Pure timing rules shared by the website and
 * the Android app (core/CodronIdle.kt mirrors these numbers).
 *
 * The workspace stops on its own after CODRON_AUTO_STOP_MINUTES without use.
 * Live panels (Console, Preview polling) would otherwise keep it awake, so the
 * page watches real input (typing, taps, scrolling) instead of network calls:
 *  - "active": someone used the page recently, live panels may refresh.
 *  - "warning": no input for (auto-stop − 2) minutes; show "Keep working".
 *  - "idle": no input for the whole auto-stop window; live panels stop, the
 *    workspace is allowed to pause and the page offers "Resume".
 */
import { CODRON_AUTO_STOP_MINUTES } from "./codron-pricing";

export type IdlePhase = "active" | "warning" | "idle";
export const CODRON_IDLE_WARNING_LEAD_MS = 2 * 60_000;

export function idleState(
  lastInputAt: number,
  now: number,
  autoStopMinutes: number = CODRON_AUTO_STOP_MINUTES,
): { phase: IdlePhase; secondsLeft: number } {
  const windowMs = Math.max(1, autoStopMinutes) * 60_000;
  const quiet = Math.max(0, now - lastInputAt);
  const left = windowMs - quiet;
  if (left <= 0) return { phase: "idle", secondsLeft: 0 };
  const warnAt = Math.max(windowMs - CODRON_IDLE_WARNING_LEAD_MS, windowMs / 2);
  return { phase: quiet >= warnAt ? "warning" : "active", secondsLeft: Math.ceil(left / 1000) };
}

/** "1:05" style countdown for the notice. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
