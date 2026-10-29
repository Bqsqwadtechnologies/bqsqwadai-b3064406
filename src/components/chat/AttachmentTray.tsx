import { FileText, RefreshCcw, X } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { ComposerAttachment } from "@/hooks/use-composer-attachments";

type Props = {
  attachments: ComposerAttachment[];
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  className?: string;
};

const formatSize = (bytes: number) =>
  bytes > 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function AttachmentTray({ attachments, onRemove, onRetry, className }: Props) {
  const [preview, setPreview] = useState<ComposerAttachment | null>(null);
  if (attachments.length === 0) return null;

  return (
    <>
    <div
      className={cn(
        // Multiple files scroll horizontally so the composer never grows tall.
        "flex w-full gap-2 overflow-x-auto overscroll-x-contain px-3 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >

      {attachments.map((a) => (
        <div
          key={a.id}
          className={cn(
            "relative flex w-[min(82vw,360px)] max-w-full shrink-0 flex-col items-stretch gap-2 rounded-xl border bg-white/5 p-2.5",
            a.status === "error" ? "border-destructive/60" : "border-white/10",
          )}
        >
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-black/60">
            {a.previewUrl ? (
              <img src={a.previewUrl} alt={a.name} className="size-full object-contain" />
            ) : (
              <div className="flex size-full items-center justify-center text-muted-foreground">
                <FileText className="size-8" />
              </div>
            )}
            {a.status === "uploading" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65 backdrop-blur-[2px]" role="status" aria-live="polite">
                <div className="flex h-9 items-end justify-center gap-1" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((bar) => (
                    <span key={bar} className="w-1.5 rounded-full bg-sky-300 animate-pulse" style={{ height: `${12 + (bar % 3) * 7}px`, animationDelay: `${bar * 100}ms` }} />
                  ))}
                </div>
                <span className="text-sm font-semibold text-white">{a.progress}%</span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-medium text-white" title={a.name}>{a.name}</p>
            {a.lineCount !== undefined && (
              <button type="button" className="mt-1 text-left text-[10px] text-sky-300 hover:underline" onClick={() => setPreview(a)}>
                {a.lineCount} lines · Preview text
              </button>
            )}
            {a.status === "uploading" ? (
              <>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-neon transition-[width] duration-200 ease-out"
                    style={{ width: `${a.progress}%` }}
                  />
                </div>
                <p className="mt-0.5 text-[10px] text-muted-foreground">Uploading {a.progress}%</p>
              </>
            ) : a.status === "error" ? (
              <button
                type="button"
                onClick={() => onRetry(a.id)}
                className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-destructive"
              >
                <RefreshCcw className="size-3" /> Retry
              </button>
            ) : (
              <p className="mt-0.5 text-[10px] text-muted-foreground">Ready . {formatSize(a.size)}</p>
            )}
          </div>

          <button
            type="button"
            aria-label={`Remove ${a.name}`}
            onClick={() => onRemove(a.id)}
            className="absolute right-2 top-2 z-10 flex size-7 items-center justify-center rounded-full border border-white/20 bg-black/90 text-muted-foreground hover:text-white"
          >
            <X className="size-3" />
          </button>
        </div>
      ))}
    </div>
      <Dialog open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-h-[80vh] max-w-2xl overflow-hidden">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{preview?.name ?? "Pasted text"}</p>
            <p className="mt-1 text-xs text-muted-foreground">{preview?.lineCount ?? 0} lines · preview limited to 4,000 characters</p>
            <pre className="mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3 text-xs">{preview?.textPreview ?? ""}</pre>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
