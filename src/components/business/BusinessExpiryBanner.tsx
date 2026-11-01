import { useEffect, useState } from "react";

export function BusinessExpiryBanner({
  expiresAtIso,
  serverNowIso,
}: {
  expiresAtIso: string | null;
  serverNowIso?: string;
}) {
  if (!expiresAtIso || !Number.isFinite(Date.parse(expiresAtIso))) {
    return (
      <div className="rounded-xl border bg-muted/40 px-4 py-3 text-sm text-muted-foreground" role="status">
        Plan expiry information is unavailable until the live business entitlement is connected.
      </div>
    );
  }
  const serverOffset =
    serverNowIso && Number.isFinite(Date.parse(serverNowIso))
      ? Date.parse(serverNowIso) - Date.now()
      : 0;
  const [now, setNow] = useState(() => Date.now() + serverOffset);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + serverOffset), 30_000);
    return () => clearInterval(t);
  }, [serverOffset]);

  const end = Date.parse(expiresAtIso);
  if (!Number.isFinite(end)) return null;
  const remaining = end - now;
  const abs = Math.max(0, remaining);
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const mins = Math.floor((abs % 3_600_000) / 60_000);
  const urgent = remaining <= 12 * 3_600_000;
  const text =
    remaining <= 0
      ? "Your Business plan has expired. Renew to restore AI replies."
      : `Your Business plan expires in ${days}d ${hours}h ${mins}m`;

  return (
    <div
      className={`rounded-xl border px-4 py-3 text-sm ${
        urgent ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/40"
      }`}
      role="status"
    >
      {text}
    </div>
  );
}
