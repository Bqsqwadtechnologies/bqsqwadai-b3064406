import { useEffect, useRef } from "react";

/**
 * Runs `fn` every `ms` milliseconds, but only while the browser tab is visible.
 * When a hidden tab becomes visible again and the last run is older than `ms`,
 * it runs once straight away. Background tabs make no server (or Firebase) calls.
 */
export function useVisibleInterval(fn: () => unknown, ms: number, enabled = true) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    let last = Date.now();
    const run = () => {
      last = Date.now();
      void Promise.resolve()
        .then(() => fnRef.current())
        .catch(() => undefined);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, ms);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= ms) run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ms, enabled]);
}
