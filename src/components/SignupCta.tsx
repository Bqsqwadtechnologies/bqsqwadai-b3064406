import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";

/**
 * "Create Free Account" call-to-action. Signed-in users never see a signup
 * prompt — they get a dashboard shortcut instead.
 */
export function SignupCta({
  variant = "silver",
  size = "xl",
  className,
}: {
  variant?: "silver" | "neon" | "hero";
  size?: "sm" | "lg" | "xl";
  className?: string;
}) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) {
    return (
      <Button asChild variant={variant} size={size} className={className}>
        <Link to="/dashboard">Open your dashboard</Link>
      </Button>
    );
  }
  return (
    <Button asChild variant={variant} size={size} className={className}>
      <Link to="/signup">Create Free Account</Link>
    </Button>
  );
}
