export function BusinessStorageMeter(props: {
  usedBytes: number;
  totalBytes: number;
  showAddonOffer: boolean;
  showRenewalOnly: boolean;
}) {
  const pct = props.totalBytes > 0 ? Math.min(100, (props.usedBytes / props.totalBytes) * 100) : 0;
  return (
    <div className="rounded-2xl border p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">Business storage</span>
        <span className="text-muted-foreground">{pct.toFixed(0)}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {(props.usedBytes / (1024 * 1024)).toFixed(1)} MB of {(props.totalBytes / (1024 * 1024)).toFixed(0)} MB
      </p>
      {props.showRenewalOnly ? (
        <p className="mt-2 text-sm text-destructive">Renew your plan to restore full service.</p>
      ) : null}
      {props.showAddonOffer ? (
        <p className="mt-2 text-sm">You are near your limit. A storage add-on is available.</p>
      ) : null}
    </div>
  );
}
