import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  createUserWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { Mail, KeyRound, ArrowRight, RefreshCcw } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/AuthShell";
import { GoogleButton } from "@/components/GoogleButton";
import { firebaseAuthErrorMessage, getFirebaseAuth, googleProvider } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { requestSignupOtp, validateSignupOtp } from "@/lib/otp/otp.functions";
import { syncUserProfile } from "@/lib/account.functions";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Create your free account — BQ Sqwad AI" },
      {
        name: "description",
        content: "Create a free BQ Sqwad AI account and start your AI's very first day.",
      },
    ],
  }),
  component: SignUp,
});

function SignUp() {
  const navigate = useNavigate();
  const { user } = useAuth();
  
  const [step, setStep] = useState<"details" | "otp">("details");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (user) void navigate({ to: "/chat", replace: true });
  }, [user, navigate]);

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);

  const handleRequestOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      toast.error("Use a password with at least 8 characters.");
      return;
    }
    
    setBusy(true);
    try {
      const res = await requestSignupOtp({ data: { email: email.trim() } });
      if (res.success) {
        toast.success(res.message);
        setStep("otp");
        if (res.cooldownSeconds) setCooldown(res.cooldownSeconds);
        else setCooldown(60);
      } else {
        toast.error(res.message);
      }
    } catch (error) {
      toast.error("Could not send verification code.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAndSignUp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (otp.length !== 6) {
      toast.error("Enter the 6-digit code sent to your email.");
      return;
    }

    setBusy(true);
    try {
      const verifyRes = await validateSignupOtp({ data: { email: email.trim(), otp } });
      if (!verifyRes.success) {
        toast.error(verifyRes.message);
        setBusy(false);
        return;
      }

      const auth = getFirebaseAuth();
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
      }
      // Do not rely only on the AuthProvider's background sync: finish the
      // trusted profile + one-time welcome-credit grant before entering chat.
      const idToken = await cred.user.getIdToken(true);
      const syncedProfile = await syncUserProfile({
        data: { idToken, fullName: fullName.trim() || undefined },
      });
      trackEvent("sign_up", { method: "email" });
      toast.success(
        Number((syncedProfile as { credits?: number }).credits) >= 2
          ? "Welcome to BQ Sqwad AI! Your 2 welcome credits are ready."
          : "Welcome to BQ Sqwad AI!",
      );
      await navigate({ to: "/chat" });

    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const credential = await signInWithPopup(getFirebaseAuth(), googleProvider());
      const idToken = await credential.user.getIdToken(true);
      const syncedProfile = await syncUserProfile({
        data: { idToken, fullName: credential.user.displayName ?? undefined },
      });
      trackEvent("sign_up", { method: "google" });
      if (Number((syncedProfile as { credits?: number }).credits) >= 2) {
        toast.success("Your 2 welcome credits are ready.");
      }
      await navigate({ to: "/chat" });
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (step === "otp") {
    return (
      <AuthShell variant="signup"
        title="Verify your email"
        subtitle={`We sent a code to ${email}`}
        footer={
          <button 
            onClick={() => setStep("details")} 
            className="text-xs text-muted-foreground hover:text-neon underline"
          >
            Change email address
          </button>
        }
      >
        <form className="space-y-5" onSubmit={handleVerifyAndSignUp}>
          <div className="space-y-2">
            <Label htmlFor="otp">Verification Code</Label>
            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                id="otp"
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="pl-10 tracking-[0.5em] font-bold text-center text-lg"
                required
              />
            </div>
          </div>
          
          <Button type="submit" variant="hero" size="lg" className="w-full" disabled={busy}>
            {busy ? <Spinner className="mr-2 size-4 animate-pulse" /> : <ArrowRight className="mr-2 size-4" />}
            Verify & Create Account
          </Button>

          <Button 
            type="button" 
            variant="ghost" 
            size="sm" 
            className="w-full"
            disabled={busy || cooldown > 0}
            onClick={handleRequestOtp}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : (
              <span className="flex items-center gap-2">
                <RefreshCcw className="size-3" />
                Resend code
              </span>
            )}
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell variant="signup"
      title="Create your account"
      subtitle="Today becomes your AI's birthday."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="text-neon hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <GoogleButton onClick={handleGoogle} disabled={busy} label="Sign up with Google" />
      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
      <form className="space-y-5" onSubmit={handleRequestOtp}>
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input
            id="name"
            placeholder="Your name"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-10"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <label className="flex items-start gap-3 text-xs text-muted-foreground">
          <input
            type="checkbox"
            required
            className="mt-0.5 size-4 accent-current"
            aria-label="Accept the Privacy Policy and Terms"
          />
          <span>
            I have read and accept the{" "}
            <Link to="/privacy-policy" className="text-neon underline">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link to="/terms" className="text-neon underline">
              Terms
            </Link>
            . This is required to create a BQ Sqwad AI account.
          </span>
        </label>
        <Button type="submit" variant="hero" size="lg" className="w-full" disabled={busy}>
          {busy && <Spinner className="mr-2 size-4 animate-pulse" />}
          Continue
        </Button>

      </form>
    </AuthShell>
  );
}