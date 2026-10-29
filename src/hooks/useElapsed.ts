import { useEffect, useState } from "react";

/** Live elapsed timer that survives re-renders; stops when endedAtMs is set. */
export function useElapsed(startedAtMs: number, endedAtMs?: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endedAtMs) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endedAtMs]);
  const s = Math.max(0, Math.floor(((endedAtMs ?? now) - startedAtMs) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export const AI_PHASE_PHRASES = [
  "Understanding your request",
  "Planning the next steps",
  "Inspecting the repository",
  "Mapping the project structure",
  "Reading source code",
  "Tracing a bug",
  "Checking configuration",
  "Preparing an edit",
  "Writing code",
  "Updating project files",
  "Connecting a service",
  "Checking token prices",
  "Calculating credit usage",
  "Reviewing API responses",
  "Running verification tests",
  "Checking test failures",
  "Fixing a reported error",
  "Validating the latest changes",
  "Reviewing security permissions",
  "Saving the current changes",
  "Preparing the final result",
  "Waiting for a provider response",
  "Retrying a failed request",
  "Cancelling the current operation",
] as const;
