import { useState, useEffect } from "react";
import { AlertTriangle, Lock, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { adminGeneratePasskeyLoginOptions, adminVerifyPasskeyLogin } from "@/lib/admin-learning.functions";
import { startAuthentication } from "@simplewebauthn/browser";
import { getFirebaseAuth } from "@/lib/firebase";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => Promise<void>;
  confirmText?: string;
  confirmPhrase?: string;
  requireStepUp?: boolean;
}

export function ConfirmSensitiveAction({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  confirmText = "Confirm",
  confirmPhrase,
  requireStepUp = false,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [steppedUp, setSteppedUp] = useState(false);

  useEffect(() => {
    if (open) {
      setPhrase("");
      setSteppedUp(false);
    }
  }, [open]);

  const handleStepUp = async () => {
    setLoading(true);
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in again.");

      const options = await adminGeneratePasskeyLoginOptions({ data: { uid: user.uid } });
      const authentication = await startAuthentication({ optionsJSON: options as any });
      
      const verified = await adminVerifyPasskeyLogin({ 
        data: { uid: user.uid, authentication: authentication as any } 
      });

      if (verified.verified) {
        setSteppedUp(true);
        toast.success("Security verified.");
      } else {
        toast.error("Security verification failed.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Step-up failed");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (confirmPhrase && phrase !== confirmPhrase) {
      toast.error(`Please type "${confirmPhrase}" to confirm.`);
      return;
    }

    if (requireStepUp && !steppedUp) {
      toast.error("Biometric verification required.");
      return;
    }

    setLoading(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
    } finally {
      setLoading(false);
    }
  };

  const needsConfirmation = !!confirmPhrase;
  const isConfirmDisabled = loading || (needsConfirmation && phrase !== confirmPhrase) || (requireStepUp && !steppedUp);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-full bg-destructive/10">
              <AlertTriangle className="size-5 text-destructive" />
            </div>
            <DialogTitle>{title}</DialogTitle>
          </div>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {requireStepUp && !steppedUp && (
            <div className="space-y-2">
              <Label>Identity Verification</Label>
              <Button
                variant="silver"
                className="w-full gap-2"
                onClick={handleStepUp}
                disabled={loading}
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
                Verify Identity with Biometrics
              </Button>
              <p className="text-xs text-muted-foreground">
                This sensitive action requires fresh biometric verification.
              </p>
            </div>
          )}

          {requireStepUp && steppedUp && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center gap-2">
              <div className="size-2 rounded-full bg-emerald-400 animate-pulse" />
              Identity verified
            </div>
          )}

          {needsConfirmation && (
            <div className="space-y-2">
              <Label>
                To confirm, type <span className="font-mono font-bold text-foreground">"{confirmPhrase}"</span>
              </Label>
              <Input
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
                placeholder={confirmPhrase}
                autoFocus
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={isConfirmDisabled}
            className="gap-2"
          >
            {loading && phrase === confirmPhrase && <Loader2 className="size-4 animate-spin" />}
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}