/**
 * "Install BQ Sqwad AI" — a professional, dismissible install invitation.
 *
 * It never lies about capability: the native prompt is only offered when the
 * browser actually gives us one, and iOS gets its real Share-sheet steps.
 */
import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/Logo";
import {
  floatingCapability,
  isStandalone,
  promptInstall,
  subscribeFloating,
  watchInstallability,
} from "@/lib/floating-mode";

const DISMISS_KEY = "bq.install.dismissed";

function dismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function InstallAppPrompt() {
  const [visible, setVisible] = useState(false);
  const [installable, setInstallable] = useState(false);
  const [ios, setIos] = useState(false);
  const [showIosSteps, setShowIosSteps] = useState(false);

  useEffect(() => {
    if (isStandalone() || dismissed()) return;
    setIos(isIos());
    const stopWatching = watchInstallability();
    const sync = () => setInstallable(floatingCapability().installable);
    const unsubscribe = subscribeFloating(sync);
    sync();
    const timer = window.setTimeout(() => setVisible(true), 2500);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      stopWatching();
    };
  }, []);

  if (!visible || (!installable && !ios)) return null;

  const close = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* storage blocked */
    }
  };

  return (
    <div className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-md rounded-2xl border border-border/60 bg-card/95 p-4 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl">
      <button
        type="button"
        onClick={close}
        aria-label="Dismiss install prompt"
        className="absolute right-2 top-2 grid size-7 place-items-center rounded-full text-muted-foreground hover:text-foreground"
      >
        <X className="size-4" />
      </button>
      <div className="flex items-start gap-3">
        <LogoMark size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-semibold">Install BQ Sqwad AI</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Get the full app experience — its own icon, full-screen dark interface and faster
            launches.
          </p>

          {showIosSteps ? (
            <ol className="mt-3 space-y-1 text-xs text-muted-foreground">
              <li>
                1. Tap <Share className="inline size-3" /> Share in Safari.
              </li>
              <li>2. Choose “Add to Home Screen”.</li>
              <li>3. Tap “Add” — BQ Sqwad AI appears on your home screen.</li>
            </ol>
          ) : (
            <div className="mt-3 flex gap-2">
              {installable ? (
                <Button
                  size="sm"
                  onClick={() => {
                    void promptInstall().then((ok) => {
                      if (ok) close();
                    });
                  }}
                >
                  <Download className="mr-2 size-4" /> Install app
                </Button>
              ) : (
                <Button size="sm" onClick={() => setShowIosSteps(true)}>
                  <Share className="mr-2 size-4" /> How to install
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={close}>
                Not now
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}