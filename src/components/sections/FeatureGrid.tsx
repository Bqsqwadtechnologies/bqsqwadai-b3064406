import type { Feature } from "@/lib/site-data";

export function FeatureGrid({ items }: { items: Feature[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(({ icon: Icon, title, description }) => (
        <article key={title} className="panel group p-6">
          <div className="mb-4 inline-flex rounded-xl border border-neon/30 bg-neon/10 p-3 text-neon transition-all group-hover:shadow-[var(--glow-neon)]">
            <Icon className="size-5" />
          </div>
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        </article>
      ))}
    </div>
  );
}
