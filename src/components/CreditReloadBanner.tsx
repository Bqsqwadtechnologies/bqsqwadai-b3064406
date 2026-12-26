import { Link } from "@tanstack/react-router";

/**
 * Explains that the one-time new-account welcome balance does not renew.
 */
export function CreditReloadBanner({
  totalCredits,
  className = "",
}: {
  totalCredits: number;
  dailyCredits?: number;
  className?: string;
}) {
  if (totalCredits > 0) return null;

  return (
    <div
      role="status"
      className={`rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-xs text-amber-100 ${className}`}
    >
      Your one-time welcome credits do not renew daily. Add credits or activate a plan to continue.{" "}
      <Link to="/credits" className="font-semibold underline underline-offset-2">
        Add credits
      </Link>
    </div>
  );
}
