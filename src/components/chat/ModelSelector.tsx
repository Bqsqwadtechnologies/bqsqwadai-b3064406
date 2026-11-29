/**
 * Model selector chip + popover (Prompt G).
 * Sits directly under the message box. Users see only display names,
 * icons and descriptions — never provider IDs or prices.
 */
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Code2, Lock, Sparkles, Star } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { getFirebaseAuth } from "@/lib/firebase";

export type PublicModel = {
  modelKey: string;
  displayName: string;
  icon: string;
  description: string;
  sortOrder: number;
  locked: boolean;
  lockReason: string | null;
};

function ModelIcon({ icon, className }: { icon: string; className?: string }) {
  if (icon === "code-circuit") return <Code2 className={className} />;
  if (icon === "star-spark") return <Sparkles className={className} />;
  return <Star className={className} />;
}

export function ModelSelector({
  selectedKey,
  onSelect,
  onBuyCredits,
  className,
  open: controlledOpen,
  onOpenChange,
}: {
  selectedKey: string;
  onSelect: (model: PublicModel) => void;
  onBuyCredits?: () => void;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [models, setModels] = useState<PublicModel[]>([]);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      const user = getFirebaseAuth().currentUser;
      if (user) {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      }
      const res = await fetch("/api/public/models", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load models");
      const data = (await res.json()) as { models?: PublicModel[] };
      setModels((data.models ?? []).sort((a, b) => a.sortOrder - b.sortOrder));
    } catch {
      setModels([
        {
          modelKey: "bq-7-star",
          displayName: "ChatGPT 6 Luna (BQ-7-Star)",
          icon: "star-spark",
          description: "Flagship intelligence powered by GPT-6 Luna",
          sortOrder: 1,
          locked: false,
          lockReason: null,
        },
        {
          modelKey: "bq-codron",
          displayName: "GPT 5.6 Luna (BQ-Codron)",
          icon: "code-circuit",
          description: "Coding advice · Intelligence · Ultra fast",
          sortOrder: 2,
          locked: true,
          lockReason: "purchased_credits_required",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected =
    models.find((m) => m.modelKey === selectedKey) ??
    models[0] ?? {
      modelKey: "bq-7-star",
      displayName: "ChatGPT 6 Luna (BQ-7-Star)",
      icon: "star-spark",
      description: "Flagship intelligence powered by GPT-6 Luna",
      sortOrder: 1,
      locked: false,
      lockReason: null,
    };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/40 px-3 py-1 text-xs font-medium text-foreground transition hover:bg-muted",
            className,
          )}
        >
          <ModelIcon icon={selected.icon} className="size-3.5 text-primary" />
          <span>{selected.displayName}</span>
          <ChevronDown className="size-3.5 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2" sideOffset={8}>
        <p className="px-2 pb-2 text-xs font-semibold text-muted-foreground">Choose a model</p>
        <div className="space-y-1">
          {loading ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">Loading…</p>
          ) : (
            models.map((model) => (
              <button
                key={model.modelKey}
                type="button"
                className={cn(
                  "flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition",
                  model.modelKey === selected.modelKey
                    ? "bg-primary/10 ring-1 ring-primary/30"
                    : "hover:bg-muted/60",
                  model.locked && "opacity-80",
                )}
                onClick={() => {
                  if (model.locked && model.lockReason === "purchased_credits_required") {
                    onBuyCredits?.();
                    setOpen(false);
                    return;
                  }
                  if (!model.locked) {
                    onSelect(model);
                    setOpen(false);
                  }
                }}
              >
                <ModelIcon icon={model.icon} className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold">{model.displayName}</span>
                    {model.locked ? <Lock className="size-3 opacity-60" /> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{model.description}</p>
                  {model.locked && model.lockReason === "purchased_credits_required" ? (
                    <p className="mt-0.5 text-[11px] font-medium text-primary">
                      Available with purchased credits
                    </p>
                  ) : null}
                </div>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
