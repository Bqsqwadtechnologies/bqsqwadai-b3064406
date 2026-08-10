/**
 * Real map display. Coordinates always come from the device or a live geocode
 * — never invented — and the embed is rendered from those exact values.
 */
export function DeviceMap({
  lat,
  lon,
  label,
  zoomSpan = 0.01,
}: {
  lat: number;
  lon: number;
  label?: string;
  zoomSpan?: number;
}) {
  const bbox = [lon - zoomSpan, lat - zoomSpan / 2, lon + zoomSpan, lat + zoomSpan / 2]
    .map((n) => n.toFixed(6))
    .join(",");
  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-card">
      <iframe
        title={label ? `Map of ${label}` : "Map"}
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}`}
        className="h-56 w-full border-0"
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    </div>
  );
}
