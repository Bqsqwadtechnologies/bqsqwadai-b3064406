import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { signInWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import { trackEvent } from "@/lib/analytics";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/AuthShell";
import { GoogleButton } from "@/components/GoogleButton";
import { firebaseAuthErrorMessage, getFirebaseAuth } from "@/lib/firebase";
import { completeGoogleRedirect, signInWithGoogle } from "@/lib/google-auth";
import { PASSWORD_REQUIREMENTS_MESSAGE } from "@/lib/password-policy";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Log in — BQ Sqwad AI" },
      {
        name: "description",
        content: "Log in to your BQ Sqwad AI account and continue where you left off.",
      },
      { property: "og:title", content: "Log in — BQ Sqwad AI" },
      { property: "og:description", content: "Access your personal AI companion." },
    ],
  }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) void navigate({ to: "/chat", replace: true });
  }, [user, isAdmin, navigate]);

  // Finishes a Google sign-in that used the full-page redirect fallback.
  useEffect(() => {
    let active = true;
    completeGoogleRedirect()
      .then((result) => {
        if (!result || !active) return;
        trackEvent(result.flow === "signup" ? "sign_up" : "login", { method: "google" });
        void navigate({ to: "/chat" });
      })
      .catch((error) => {
        if (active) toast.error(firebaseAuthErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      trackEvent("login", { method: "email" });
      toast.success("Welcome back!");
      // The auth effect above routes admins to /admin once the role resolves.
      await navigate({ to: "/chat" });

    } catch (error) {
      const message = firebaseAuthErrorMessage(error);
      toast.error(
        message === PASSWORD_REQUIREMENTS_MESSAGE
          ? "Your password needs updating to meet the new requirements. Use \"Forgot password?\" to set a new one."
          : message,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Syncs the account profile (and first-time welcome credits) on login too.
      const result = await signInWithGoogle("login");
      if (!result) return; // Redirecting to Google; completed on return.
      trackEvent("login", { method: "google" });
      await navigate({ to: "/chat" });
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim()) {
      toast.error("Enter your email address first.");
      return;
    }
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim(), {
        url: `${window.location.origin}/login`,
      });
      toast.success("Password reset email sent.");
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    }
  };

  return (
    <AuthShell variant="signin"
      title="Welcome back"
      subtitle="Log in to continue with your AI."
      footer={
        <>
          No account yet?{" "}
          <Link to="/signup" className="text-neon hover:underline">
            Create one free
          </Link>
        </>
      }
    >
      <GoogleButton onClick={handleGoogle} disabled={busy} label="Continue with Google" />
      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
      <form className="space-y-5" onSubmit={handleLogin}>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs text-neon hover:underline"
            >
              Forgot password?
            </button>
          </div>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <Button type="submit" variant="hero" size="lg" className="w-full" disabled={busy}>
          {busy && <Spinner className="mr-2 size-4 animate-pulse" />}
          Log in
        </Button>
      </form>
    </AuthShell>
  );
}
