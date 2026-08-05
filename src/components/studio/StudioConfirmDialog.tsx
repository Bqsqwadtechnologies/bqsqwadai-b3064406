import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

export function StudioConfirmDialog({
  open,
  onOpenChange,
  title,
  quality,
  duration,
  cost,
  balance,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  quality?: string;
  duration?: string;
  cost: number;
  balance: number | null;
  busy?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Confirm generation</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 rounded-lg border border-border/60 bg-card/50 p-3 text-sm">
          {quality && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Quality</span>
              <span className="font-medium">{quality}</span>
            </div>
          )}
          {duration && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Duration</span>
              <span className="font-medium">{duration}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-muted-foreground">Estimated cost</span>
            <span className="font-semibold text-neon">{cost} credits</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Your balance</span>
            <span
              className={
                balance !== null && balance < cost ? "font-medium text-destructive" : "font-medium"
              }
            >
              {balance ?? "—"}
            </span>
          </div>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
            Confirm & generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
