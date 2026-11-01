export function BusinessStorageMeter(props: {
  usedBytes: number | null;
  totalBytes: number | null;
  showAddonOffer: boolean;
  showRenewalOnly: boolean;
}) {
  const hasLiveUsage = typeof props.usedBytes === "number" && Number.isFinite(props.usedBytes) && typeof props.totalBytes === "number" && Number.isFinite(props.totalBytes) && props.totalBytes > 0;
  const usedBytes = hasLiveUsage ? Math.max(0, Number(props.usedBytes)) : 0;
  const totalBytes = hasLiveUsage ? Math.max(0, Number(props.totalBytes)) : 0;
  const pct = hasLiveUsage ? Math.min(100, (usedBytes / totalBytes) * 100) : 0;
  return (
    <div className="rounded-2xl border p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">Business storage</span>
        <span className="text-muted-foreground">{hasLiveUsage ? `${pct.toFixed(0)}%` : "Unavailable"}</span>
      </div>
      {hasLiveUsage ? (
        <>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {(usedBytes / (1024 * 1024)).toFixed(1)} MB of {(totalBytes / (1024 * 1024)).toFixed(0)} MB
          </p>
        </>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          Live storage usage is unavailable until the business storage record is connected.
        </p>
      )}
      {props.showRenewalOnly ? (
        <p className="mt-2 text-sm text-destructive">Renew your plan to restore full service.</p>
      ) : null}
      {props.showAddonOffer ? (
        <p className="mt-2 text-sm">You are near your limit. A storage add-on is available.</p>
      ) : null}
    </div>
  );
}
