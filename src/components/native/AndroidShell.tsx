/**
 * Android shell behaviours for the Capacitor build of BQ Sqwad AI.
 *
 * Two things Android users expect and the web app cannot provide on its own:
 *
 *  1. The hardware Back button / back gesture walks the in-app history stack
 *     (Chat -> Dashboard, Project -> Animation Studio) instead of killing the
 *     app. Only a real root screen with nothing left to pop exits, and it needs
 *     a confirming second press.
 *  2. An honest connection banner. When the device drops offline we say so —
 *     we never leave a request spinning forever pretending it will finish.
 *
 * In a browser or installed PWA this component renders nothing and registers
 * nothing: every listener lives behind the native-platform check.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { isNativeShell } from "@/lib/device/native";

const ROOT_PATHS = new Set(["/", "/dashboard", "/chat"]);

export function AndroidShell() {
  const [offline, setOffline] = useState(false);

  // Hardware Back button / back gesture.
  useEffect(() => {
    if (!isNativeShell()) return;
    let dispose: (() => void) | undefined;
    let armedForExit = false;
    let armedTimer: ReturnType<typeof setTimeout> | undefined;

    void (async () => {
      const { App } = await import("@capacitor/app");
      const handle = await App.addListener("backButton", ({ canGoBack }) => {
        const atRoot = ROOT_PATHS.has(window.location.pathname);
        if (canGoBack && !atRoot) {
          window.history.back();
          return;
        }
        if (armedForExit) {
          void App.exitApp();
          return;
        }
        armedForExit = true;
        toast("Press back again to close BQ Sqwad AI");
        armedTimer = setTimeout(() => {
          armedForExit = false;
        }, 2000);
      });
      dispose = () => void handle.remove();
    })();

    return () => {
      if (armedTimer) clearTimeout(armedTimer);
      dispose?.();
    };
  }, []);

  // Connection state: Capacitor Network natively, the browser events elsewhere.
  useEffect(() => {
    const apply = (online: boolean) => setOffline(!online);
    if (isNativeShell()) {
      let dispose: (() => void) | undefined;
      void (async () => {
        const { Network } = await import("@capacitor/network");
        const status = await Network.getStatus();
        apply(status.connected);
        const handle = await Network.addListener("networkStatusChange", (next) =>
          apply(next.connected),
        );
        dispose = () => void handle.remove();
      })();
      return () => dispose?.();
    }
    apply(navigator.onLine);
    const on = () => apply(true);
    const off = () => apply(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-border bg-card px-4 py-2 text-center text-xs text-muted-foreground"
    >
      You are offline. Chat, voice, animation and payments need a connection —
      they will work again as soon as you are back online.
    </div>
  );
}