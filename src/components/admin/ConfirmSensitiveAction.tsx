import { useState, useEffect, useCallback } from "react";
import { AlertTriangle, Lock, Loader2, Mail, Fingerprint, ShieldCheck } from "lucide-react";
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
import { startAuthentication } from "@simplewebauthn/browser";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminStepUpStatus,
  adminSendStepUpCode,
  adminVerifyStepUpCode,
  adminPasskeyStepUpOptions,
  adminVerifyPasskeyStepUp,
  adminStepUpQuestion,
  adminVerifyStepUpAnswer,
} from "@/lib/admin-stepup.functions";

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

type StepUpInfo = {
  email: string;
  passkeyAvailable: boolean;
  emailCodeAvailable: boolean;
  questionAvailable: boolean;
  questionCount: number;
  windowMinutes: number;
};

async function idToken(): Promise<string> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Your session expired. Please sign in again.");
  return user.getIdToken();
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
  const [verifying, setVerifying] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [steppedUp, setSteppedUp] = useState(false);
  const [info, setInfo] = useState<StepUpInfo | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<{ id: string; question: string } | null>(null);
  const [answer, setAnswer] = useState("");

  useEffect(() => {
    if (!open) return;
    setPhrase("");
    setSteppedUp(false);
    setCode("");
    setCodeSent(false);
    setError(null);
    setInfo(null);
    setChallenge(null);
    setAnswer("");
    if (!requireStepUp) return;
    void (async () => {
      try {
        const token = await idToken();
        const status = (await adminStepUpStatus({ data: { idToken: token } })) as StepUpInfo;
        setInfo(status);
        if (status.questionAvailable) {
          const picked = (await adminStepUpQuestion({ data: { idToken: token } })) as
            | { id: string; question: string }
            | { lockedUntil: string };
          if ("question" in picked) setChallenge(picked);
          else
            setError(
              `Security questions are locked until ${new Date(picked.lockedUntil).toLocaleTimeString()}.`,
            );
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load verification options.");
      }
    })();
  }, [open, requireStepUp]);

  const handlePasskey = useCallback(async () => {
    setVerifying(true);
    setError(null);
    try {
      const token = await idToken();
      const options = await adminPasskeyStepUpOptions({ data: { idToken: token } });
      const authentication = await startAuthentication({ optionsJSON: options as never });
      const verified = (await adminVerifyPasskeyStepUp({
        data: { idToken: await idToken(), authentication },
      })) as { verified: boolean; message: string };
      if (verified.verified) {
        setSteppedUp(true);
        toast.success("Identity verified.");
      } else {
        setError(verified.message || "Biometric verification failed.");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Biometric verification failed.";
      setError(`${message} You can verify with an email code instead.`);
    } finally {
      setVerifying(false);
    }
  }, []);

  const handleSendCode = useCallback(async () => {
    setVerifying(true);
    setError(null);
    try {
      const token = await idToken();
      const result = (await adminSendStepUpCode({ data: { idToken: token } })) as {
        success: boolean;
        message: string;
      };
      if (result.success) {
        setCodeSent(true);
        toast.success(result.message);
      } else {
        setError(result.message);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the verification code.");
    } finally {
      setVerifying(false);
    }
  }, []);

  const handleVerifyCode = useCallback(async () => {
    if (code.trim().length !== 6) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    setVerifying(true);
    setError(null);
    try {
      const token = await idToken();
      const result = (await adminVerifyStepUpCode({
        data: { idToken: token, code: code.trim() },
      })) as { verified: boolean; message: string };
      if (result.verified) {
        setSteppedUp(true);
        toast.success("Identity verified.");
      } else {
        setError(result.message);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setVerifying(false);
    }
  }, [code]);

  const handleVerifyAnswer = useCallback(async () => {
    if (!challenge || answer.trim().length === 0) {
      setError("Answer your security question to continue.");
      return;
    }
    setVerifying(true);
    setError(null);
    try {
      const result = (await adminVerifyStepUpAnswer({
        data: { idToken: await idToken(), id: challenge.id, answer: answer.trim() },
      })) as { verified: boolean; message: string };
      if (result.verified) {
        setSteppedUp(true);
        setAnswer("");
        toast.success("Identity verified.");
      } else {
        setError(result.message);
        setAnswer("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setVerifying(false);
    }
  }, [challenge, answer]);

  const handleConfirm = async () => {
    if (confirmPhrase && phrase !== confirmPhrase) {
      setError(`Please type "${confirmPhrase}" to confirm.`);
      return;
    }
    if (requireStepUp && !steppedUp) {
      setError("Verify your admin identity before continuing.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Action failed";
      setError(message);
      if (/step-up/i.test(message)) setSteppedUp(false);
    } finally {
      setLoading(false);
    }
  };

  const needsConfirmation = !!confirmPhrase;
  const isConfirmDisabled =
    loading || (needsConfirmation && phrase !== confirmPhrase) || (requireStepUp && !steppedUp);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <div className="mb-2 flex items-center gap-3">
            <div className="rounded-full bg-destructive/10 p-2">
              <AlertTriangle className="size-5 text-destructive" />
            </div>
            <DialogTitle>{title}</DialogTitle>
          </div>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {requireStepUp && !steppedUp && (
            <div className="space-y-3 rounded-lg border border-border/60 p-3">
              <div className="flex items-center gap-2">
                <Lock className="size-4 text-muted-foreground" />
                <Label className="m-0">Verify Admin</Label>
              </div>
              <p className="text-xs text-muted-foreground">
                This sensitive action needs fresh verification
                {info ? ` (valid for ${info.windowMinutes} minutes)` : ""}.
              </p>

              {info?.passkeyAvailable && (
                <Button
                  variant="silver"
                  className="w-full gap-2"
                  onClick={handlePasskey}
                  disabled={verifying}
                >
                  {verifying ? <Loader2 className="size-4 animate-spin" /> : <Fingerprint className="size-4" />}
                  Verify with fingerprint / passkey
                </Button>
              )}

              {info && !info.passkeyAvailable && (
                <p className="text-xs text-muted-foreground">
                  No passkey on this account — answer your security question or use an email code. You
                  can create a passkey in Admin → Security &amp; roles → Admin Verification.
                </p>
              )}

              {challenge && (
                <div className="space-y-2 rounded-md border border-border/60 bg-background/40 p-3">
                  <Label htmlFor="stepup-answer" className="text-xs font-normal text-muted-foreground">
                    Security question
                  </Label>
                  <p className="text-sm">{challenge.question}</p>
                  <Input
                    id="stepup-answer"
                    type="password"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Your answer"
                    autoComplete="off"
                  />
                  <Button className="w-full gap-2" onClick={handleVerifyAnswer} disabled={verifying}>
                    {verifying ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                    Verify answer
                  </Button>
                </div>
              )}

              {info && !info.questionAvailable && !info.passkeyAvailable && (
                <p className="text-xs text-muted-foreground">
                  Tip: set up a passkey and your own security questions in Admin → Security &amp; roles →
                  Admin Verification.
                </p>
              )}

              {info?.emailCodeAvailable && !codeSent && (
                <Button variant="ghost" className="w-full gap-2" onClick={handleSendCode} disabled={verifying}>
                  {verifying ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
                  Email a 6-digit code to {info.email}
                </Button>
              )}

              {codeSent && (
                <div className="space-y-2">
                  <Label htmlFor="stepup-code">Verification code</Label>
                  <Input
                    id="stepup-code"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button className="flex-1 gap-2" onClick={handleVerifyCode} disabled={verifying}>
                      {verifying ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                      Verify code
                    </Button>
                    <Button variant="ghost" onClick={handleSendCode} disabled={verifying}>
                      Resend
                    </Button>
                  </div>
                </div>
              )}

              {!info && !error && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" /> Loading verification options…
                </div>
              )}
            </div>
          )}

          {requireStepUp && steppedUp && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-400">
              <div className="size-2 animate-pulse rounded-full bg-emerald-400" />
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
              />
            </div>
          )}

          {error && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={isConfirmDisabled} className="gap-2">
            {loading && <Loader2 className="size-4 animate-spin" />}
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
