/** A50: first-run tour of a BQ-Codron workspace (same steps as the app's CodronTour). */
import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CODRON_TOUR, CODRON_TOUR_KEY, clampStep, shouldShowTour } from "@/lib/codron-tour";

export function WorkspaceTour({ canChat, onTab }: { canChat: boolean; onTab: (tab: string) => void }) {
  const [step, setStep] = useState<number | null>(null);
  useEffect(() => {
    let seen: string | null = null;
    try {
      seen = window.localStorage.getItem(CODRON_TOUR_KEY);
    } catch {
      /* private mode: show it, just can't remember */
    }
    if (shouldShowTour(seen, canChat)) setStep(0);
  }, [canChat]);
  if (step === null) return null;
  const s = CODRON_TOUR[step];
  const finish = () => {
    try {
      window.localStorage.setItem(CODRON_TOUR_KEY, "done");
    } catch {
      /* ignore */
    }
    setStep(null);
    onTab("agent");
  };
  const go = (i: number) => {
    const n = clampStep(i);
    setStep(n);
    onTab(CODRON_TOUR[n].tab);
  };
  const last = step === CODRON_TOUR.length - 1;
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="codron-tour-title"
      className="fixed bottom-4 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-primary/40 bg-background p-4 shadow-xl"
    >
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted-foreground">
            Quick tour · {step + 1} of {CODRON_TOUR.length}
          </div>
          <h2 id="codron-tour-title" className="mt-0.5 font-semibold">
            {s.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
        </div>
        <button type="button" aria-label="Close the tour" onClick={finish} className="text-muted-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={finish}>
          Skip
        </Button>
        {step > 0 && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => go(step - 1)}>
            Back
          </Button>
        )}
        <Button size="sm" className={step > 0 ? "" : "ml-auto"} onClick={() => (last ? finish() : go(step + 1))}>
          {last ? "Start building" : "Next"}
        </Button>
      </div>
    </div>
  );
}
