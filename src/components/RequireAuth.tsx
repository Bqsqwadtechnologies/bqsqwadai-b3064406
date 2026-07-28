import { useEffect, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Loader2, MailCheck } from "lucide-react";
import { sendEmailVerification } from "firebase/auth";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { firebaseAuthErrorMessage } from "@/lib/firebase";

function FullScreenLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Loader2 className="size-6 animate-spin text-neon" />
    </div>
  );
}

export function RequireAuth({
  children,
  requireVerified = true,
  requireAdmin = false,
}: {
  children: ReactNode;
  requireVerified?: boolean;
  requireAdmin?: boolean;
}) {
  const { user, profile, loading, isAdmin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/login", replace: true });
  }, [loading, user, navigate]);

  if (loading || (user && !profile)) return <FullScreenLoader />;
  if (!user) return <FullScreenLoader />;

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
          <Link to="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    );
  }

  return <>{children}</>;
}