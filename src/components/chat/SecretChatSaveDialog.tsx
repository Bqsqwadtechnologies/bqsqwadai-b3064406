import { useState } from "react";
import type { UIMessage } from "ai";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { transcript } from "@/components/AppMenu";
import { encryptSecret, generateRecoveryCode } from "@/lib/secret-chat-crypto";
import { getFirebaseAuth } from "@/lib/firebase";

type Props = {
  open: boolean;
  chatId: string;
  title: string;
  messages: UIMessage[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

export function SecretChatSaveDialog({ open, chatId, title, messages, onOpenChange, onSaved }: Props) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [recovery, setRecovery] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setPassword("");
    setConfirm("");
    setRecovery("");
    setAck(false);
    setBusy(false);
  };

  const save = async () => {
    if (password.length < 8) return toast.error("Use a password of at least 8 characters.");
    if (password !== confirm) return toast.error("Passwords do not match.");
    if (!recovery) return toast.error("Generate a recovery code first.");
    if (!ack) return toast.error("Confirm you stored the recovery code. It is not saved in plaintext.");
    const body = transcript(messages);
    if (!body) return toast.error("This conversation is empty.");
    setBusy(true);
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error("Sign in required.");
      const plaintext = JSON.stringify({ title, transcript: body });
      const primary = await encryptSecret(password, plaintext);
      const recoveryBlob = await encryptSecret(recovery, plaintext);
      const token = await user.getIdToken();
      const response = await fetch("/api/native/secret-chats", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ chatId, primary, recovery: recoveryBlob }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not save the secret chat.");
      const deleted = await fetch(`/api/native/chats?chatId=${encodeURIComponent(chatId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
      if (!deleted.ok) {
        // Do not leave a duplicate plaintext conversation in ordinary history.
        // Roll back the encrypted record so the user can retry after the delete issue is fixed.
        await fetch(`/api/native/secret-chats?chatId=${encodeURIComponent(chatId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        }).catch(() => undefined);
        throw new Error("The ordinary conversation could not be removed. The secret-chat move was rolled back; please retry.");
      }
      toast.success("Secret chat saved. The ordinary copy was removed.");
      reset();
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the secret chat.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) { if (!next) reset(); onOpenChange(next); } }}>
      <DialogContent className="max-w-md space-y-3">
        <p className="text-sm font-semibold">Add to secret chat</p>
        <p className="text-xs text-muted-foreground">
          The saved copy is encrypted in this browser before upload, and the server stores ciphertext only.
          This does not hide prompts from the selected cloud AI provider while it processes your messages.
          Unlock, auto-lock, and biometric unlock are not part of this save step.
        </p>
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Secret chat password" />
        <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm password" aria-label="Confirm secret chat password" />
        <Button type="button" variant="outline" onClick={() => setRecovery(generateRecoveryCode())} disabled={busy}>
          Generate recovery code
        </Button>
        {recovery && (
          <p className="break-all rounded-md border bg-muted p-2 font-mono text-xs" aria-label="Recovery code">{recovery}</p>
        )}
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          I stored this recovery code somewhere safe. It will not be shown again.
        </label>
        <Button type="button" onClick={() => void save()} disabled={busy} className="w-full">
          {busy ? "Encrypting…" : "Encrypt and remove ordinary copy"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
