/**
 * When the user's daily free allowance is exhausted, show a professional notice
 * above the composer: credits reload at 12:00 midnight GMT+1 (Africa/Lagos).
 * Does not invent a hard-coded clock in admin config — displays the account's
 * renewal time when available, defaulting to midnight GMT+1.
 */
import { useAuth } from "@/lib/auth-context";

export function CreditReloadBanner({
  totalCredits,
  dailyCredits,
  className = "",
}: {
  totalCredits: number;
  dailyCredits?: number;
  className?: string;
}) {
  // Only when the user is out of spendable credits.
  if (totalCredits > 0) return null;

  const { profile } = useAuth();
  const renewal = String(
    (profile as { dailyFreeCreditsRenewalTime?: string } | null)?.dailyFreeCreditsRenewalTime ||
      "00:00",
  );
  const zone = String(
    (profile as { dailyFreeCreditsTimeZone?: string } | null)?.dailyFreeCreditsTimeZone ||
      "Africa/Lagos",
  );

  const label =
    renewal === "00:00"
      ? "Your free daily allowance reloads at 12:00 midnight (GMT+1)."
      : `Your free daily allowance reloads at ${renewal} (${zone}).`;

  return (
    <div
      role="status"
      className={`rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-xs text-amber-100 ${className}`}
    >
      {label}
      {dailyCredits !== undefined && dailyCredits <= 0 ? (
        <span className="mt-0.5 block text-[11px] opacity-80">
          You can still view past messages. New messages unlock when credits reload or after a top-up.
        </span>
      ) : null}
    </div>
  );
}
