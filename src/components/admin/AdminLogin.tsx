import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { ShieldCheck, Fingerprint } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/AuthShell";
import { getFirebaseAuth, firebaseAuthErrorMessage } from "@/lib/firebase";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useNavigate } from "@tanstack/react-router";
import { startAuthentication } from "@simplewebauthn/browser";
import { adminGeneratePasskeyLoginOptions, adminVerifyPasskeyLogin } from "@/lib/admin-learning.functions";

type AuthenticationResponseJSON = any;
type PublicKeyCredentialRequestOptionsJSON = any;

export function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingUid, setPendingUid] = useState<string | null>(null);

  const handlePrimaryLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      setPendingUid(cred.user.uid);
      toast.success("Primary authentication successful. Biometric verification required.");
      // Auto-trigger passkey if possible
      await handlePasskey(cred.user.uid);
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handlePasskey = async (uid: string) => {
    try {
      setBusy(true);
      const options = (await adminGeneratePasskeyLoginOptions({ data: { uid } })) as PublicKeyCredentialRequestOptionsJSON;
      const authentication = await startAuthentication({ optionsJSON: options });
      const verified = (await adminVerifyPasskeyLogin({
        data: { uid, authentication: authentication as AuthenticationResponseJSON },
      })) as { verified: boolean };

      if (verified.verified) {
        toast.success("Welcome, Administrator.");
        void navigate({ to: "/admin", replace: true });
      } else {
        toast.error("Passkey verification failed.");
      }
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Biometric authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Admin Access"
      subtitle="Enterprise Zero-Trust Authentication"
      footer={<p className="text-xs text-muted-foreground">Restricted to authorized BQ Sqwad AI administrators only.</p>}
    >
      {!pendingUid ? (
        <form className="space-y-5" onSubmit={handlePrimaryLogin}>
          <div className="space-y-2">
            <Label htmlFor="email">Admin Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="admin@bqsqwad.ai"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <Button type="submit" variant="hero" size="lg" className="w-full" disabled={busy}>
            {busy ? <Spinner className="mr-2 size-4 animate-pulse" /> : <ShieldCheck className="mr-2 size-4" />}
            Authenticate
          </Button>
        </form>
      ) : (
        <div className="space-y-6 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-neon/10 text-neon">
            <Fingerprint className="size-6" />
          </div>
          <div className="space-y-2">
            <h3 className="text-lg font-medium">Verify Identity</h3>
            <p className="text-sm text-muted-foreground">
              Use your registered passkey or hardware security key to complete sign-in.
            </p>
          </div>
          <Button onClick={() => handlePasskey(pendingUid)} variant="hero" size="lg" className="w-full" disabled={busy}>
            {busy && <Spinner className="mr-2 size-4 animate-pulse" />}
            Use Passkey
          </Button>
          <Button onClick={() => setPendingUid(null)} variant="ghost" size="sm" className="w-full">
            Back to login
          </Button>
        </div>
      )}
    </AuthShell>
  );
}
