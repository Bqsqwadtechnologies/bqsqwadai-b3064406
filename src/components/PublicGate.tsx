import { type ReactNode } from "react";
import { Spinner } from "@/components/ui/spinner";

import { useAuth } from "@/lib/auth-context";

/**
 * Public-first gate.
 *
 * Unlike `RequireAuth` (which redirects anonymous visitors to /login and makes
 * the page invisible to search engines), this renders a public, indexable
 * overview for signed-out visitors and only mounts the private, interactive
 * app surface for signed-in users. No private data is ever rendered publicly.
 */
export function PublicGate({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner className="size-6 animate-pulse text-neon" />
      </div>
    );
  }

  if (!user) return <>{fallback}</>;
  return <>{children}</>;
}
