/**
 * Model selector + "+" menu under/beside the composer (Prompt G).
 * Import into ChatWindow without rewriting the whole file.
 */
import { useState } from "react";
import { ModelSelector, type PublicModel } from "@/components/chat/ModelSelector";
import { PlusAttachmentMenu, type PlusAction } from "@/components/chat/PlusAttachmentMenu";

const STORAGE_KEY = "bq.selectedModelKey";

export function useSelectedModelKey(defaultKey = "bq-7-star") {
  const [key, setKey] = useState(() => {
    if (typeof window === "undefined") return defaultKey;
    return window.localStorage.getItem(STORAGE_KEY) || defaultKey;
  });
  const select = (model: PublicModel) => {
    setKey(model.modelKey);
    try {
      window.localStorage.setItem(STORAGE_KEY, model.modelKey);
    } catch {
      /* ignore */
    }
  };
  return { selectedModelKey: key, setSelectedModel: select };
}

export function ChatComposerExtras({
  selectedModelKey,
  onModelSelect,
  onBuyCredits,
  onPlusAction,
  className,
  modelPickerOpen,
  onModelPickerOpenChange,
}: {
  selectedModelKey: string;
  onModelSelect: (model: PublicModel) => void;
  onBuyCredits?: () => void;
  onPlusAction?: (action: PlusAction) => void;
  className?: string;
  modelPickerOpen?: boolean;
  onModelPickerOpenChange?: (open: boolean) => void;
}) {
  return (
    <div className={className ?? "flex items-center gap-2 px-1 pt-1"}>
      {onPlusAction ? <PlusAttachmentMenu onAction={onPlusAction} /> : null}
      <ModelSelector
        selectedKey={selectedModelKey}
        onSelect={onModelSelect}
        onBuyCredits={onBuyCredits}
        open={modelPickerOpen}
        onOpenChange={onModelPickerOpenChange}
      />
    </div>
  );
}
