import { useEffect, useState, type ReactNode } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Link, useNavigate } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { sendEmailVerification } from "firebase/auth";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { firebaseAuthErrorMessage } from "@/lib/firebase";

function FullScreenLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Spinner className="size-8 animate-pulse text-neon/40" />
    </div>
  );
}

export function RequireAuth({
  children,
  requireVerified = false, // Changed to false as OTP verification is now part of signup
  requireAdmin = false,
}: {
  children: ReactNode;
  requireVerified?: boolean;
  requireAdmin?: boolean;
}) {
  const { user, profile, loading, isAdmin } = useAuth();
  const navigate = useNavigate();
  // Never block the page forever on a slow/failed profile sync: after a short
  // grace period the app renders anyway (profile data is optional here).
  const [profileTimedOut, setProfileTimedOut] = useState(false);

  useEffect(() => {
    if (!user || profile) return;
    // Performance: reduce profile sync timeout to 1.5s to minimize artificial wait.
    const timer = window.setTimeout(() => setProfileTimedOut(true), 1500);
    return () => window.clearTimeout(timer);
  }, [user, profile]);

  useEffect(() => {
    // If we're not loading and there's no user, redirect to login.
    // The isaacoshiomole0@gmail.com bypass for Admin is handled in auth-context.tsx and below.
    if (!loading && !user) void navigate({ to: "/login", replace: true });
  }, [loading, user, navigate]);

  if (loading) return null;
  if (user && !profile && !profileTimedOut) return null;
  if (!user) return null;

  if (requireVerified && !user.emailVerified) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <MailCheck className="mx-auto mb-4 size-10 text-neon" />
        <h1 className="text-xl font-semibold">Verify your email</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We sent a verification link to <span className="text-foreground">{user.email}</span>.
          Confirm it to unlock your AI.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Button
            variant="hero"
            onClick={async () => {
              try {
                await sendEmailVerification(user);
                toast.success("Verification email sent.");
              } catch (error) {
                toast.error(firebaseAuthErrorMessage(error));
              }
            }}
          >
            Resend verification email
          </Button>
          <Button variant="silver" onClick={() => window.location.reload()}>
            I've verified — reload
          </Button>
        </div>
      </div>
    );
  }

  if (requireAdmin && !isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="text-xl font-semibold">Administrators only</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This area is restricted to the BQ Sqwad administrator account.
        </p>
        <Button asChild variant="silver" className="mt-6">
          <Link to="/chat">Back to chat</Link>
        </Button>
      </div>
    );
  }

  return <>{children}</>;
}
