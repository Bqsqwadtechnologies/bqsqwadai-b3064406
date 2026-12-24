import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
} from "firebase/auth";
import { Mail, ArrowRight, Check } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/AuthShell";
import { GoogleButton } from "@/components/GoogleButton";
import { firebaseAuthErrorMessage, getFirebaseAuth } from "@/lib/firebase";
import { completeGoogleRedirect, signInWithGoogle, welcomeCreditsReady } from "@/lib/google-auth";
import { useAuth } from "@/lib/auth-context";
import { passwordRules, validatePassword } from "@/lib/password-policy";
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

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  // Prevents the "already signed in" redirect from racing the welcome-credit
  // sync while an account is being created on this page.
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (user && !creating) void navigate({ to: "/chat", replace: true });
  }, [user, creating, navigate]);

  // Finishes a Google sign-up that used the full-page redirect fallback.
  useEffect(() => {
    let active = true;
    completeGoogleRedirect()
      .then((result) => {
        if (!result || !active) return;
        trackEvent("sign_up", { method: "google" });
        if (welcomeCreditsReady(result.profile)) toast.success("Your 2 welcome credits are ready.");
        void navigate({ to: "/chat" });
      })
      .catch((error) => {
        if (active) toast.error(firebaseAuthErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  const rules = passwordRules(password);

  const handleSignUp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const pwError = validatePassword(password);
    if (pwError) {
      toast.error(pwError);
      return;
    }

    setBusy(true);
    setCreating(true);
    try {
      const auth = getFirebaseAuth();
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);

      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
      }
      // Email confirmation is sent by the account service directly and never
      // blocks registration.
      void sendEmailVerification(cred.user).catch(() => undefined);

      // Finish the trusted profile + one-time welcome-credit grant before
      // entering chat instead of relying only on the background sync.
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
      // If the account was created but profile sync failed, still let the
      // user in; the app's auth provider retries the profile sync.
      if (getFirebaseAuth().currentUser) {
        toast.success("Account created. Finishing your setup…");
        await navigate({ to: "/chat" });
      } else {
        toast.error(firebaseAuthErrorMessage(error));
      }
    } finally {
      setBusy(false);
      setCreating(false);
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await signInWithGoogle("signup");
      if (!result) return; // Redirecting to Google; completed on return.
      trackEvent("sign_up", { method: "google" });
      if (welcomeCreditsReady(result.profile)) {
        toast.success("Your 2 welcome credits are ready.");
      }
      await navigate({ to: "/chat" });
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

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
      <form className="space-y-5" onSubmit={handleSignUp}>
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
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="8+ characters, A-Z, a-z and 0-9"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-16"
              aria-describedby="password-rules"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-neon"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <ul id="password-rules" className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {rules.map((rule) => (
              <li
                key={rule.label}
                className={`flex items-center gap-1.5 ${rule.met ? "text-neon" : "text-muted-foreground"}`}
              >
                {rule.met ? <Check className="size-3" /> : <span className="inline-block size-3 text-center">•</span>}
                {rule.label}
              </li>
            ))}
          </ul>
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
          {busy ? <Spinner className="mr-2 size-4 animate-pulse" /> : <ArrowRight className="mr-2 size-4" />}
          {busy ? "Creating account…" : "Create account"}
        </Button>

      </form>
    </AuthShell>
  );
}