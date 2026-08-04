/**
 * Change-password dialog reachable from the three-dot menu.
 *
 * Firebase requires a fresh re-authentication before a password change, so the
 * current password is always asked for. Google-only accounts are told to change
 * their password with Google instead.
 */
import { useState } from "react";
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";

export function PasswordDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const user = typeof window === "undefined" ? null : getFirebaseAuth().currentUser;
  const hasPassword = user?.providerData.some((p) => p.providerId === "password") ?? false;

  const submit = async () => {
    if (!user?.email) {
      toast.error("You are signed out.");
      return;
    }
    if (next.length < 8) {
      toast.error("Use at least 8 characters for the new password.");
      return;
    }
    if (next !== confirm) {
      toast.error("The new passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
      await updatePassword(user, next);
      toast.success("Password updated.");
      setCurrent("");
      setNext("");
      setConfirm("");
      onOpenChange(false);
    } catch (error) {
      const code = (error as { code?: string })?.code ?? "";
      toast.error(
        code.includes("wrong-password") || code.includes("invalid-credential")
          ? "That current password is not correct."
          : code.includes("too-many-requests")
            ? "Too many attempts. Please try again in a few minutes."
            : "Could not change your password. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-neon" /> Password &amp; security
          </DialogTitle>
          <DialogDescription>
            {hasPassword
              ? "Confirm your current password, then choose a new one."
              : "This account signs in with Google, so there is no password to change here. Manage it in your Google account."}
          </DialogDescription>
        </DialogHeader>
        {hasPassword && (
          <div className="space-y-3">
            <Input
              type="password"
              autoComplete="current-password"
              placeholder="Current password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="New password (min 8 characters)"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="Repeat new password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {hasPassword && (
            <Button variant="hero" onClick={() => void submit()} disabled={saving}>
              {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
              Update password
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
