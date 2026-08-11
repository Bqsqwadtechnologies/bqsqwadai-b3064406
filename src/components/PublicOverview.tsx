import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { SignupCta } from "@/components/SignupCta";

export type OverviewItem = { h: string; p: string };

/**
 * Public, crawlable overview of a product surface whose interactive tools need
 * an account. Rendered for signed-out visitors so the page is indexable.
 */
export function PublicOverview({
  eyebrow,
  title,
  description,
  items,
  note,
  primary,
}: {
  eyebrow: string;
  title: string;
  description: string;
  items: OverviewItem[];
  note?: string;
  primary?: { to: string; label: string };
}) {
  return (
    <Layout>
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <Section className="pt-0">
        <div className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-2">
          {items.map((item) => (
            <div key={item.h} className="panel p-6 text-left">
              <h2 className="text-base font-semibold">{item.h}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{item.p}</p>
            </div>
          ))}
        </div>
        {note ? (
          <p className="mx-auto mt-8 max-w-3xl text-center text-sm text-muted-foreground">{note}</p>
        ) : null}
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <SignupCta variant="hero" size="xl" />
          <Button asChild variant="neon" size="xl">
            <Link to="/pricing">See plans and pricing</Link>
          </Button>
          {primary ? (
            <Button asChild variant="silver" size="xl">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <Link to={primary.to as any}>{primary.label}</Link>
            </Button>
          ) : null}
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link to="/login" className="text-neon hover:underline">
            Sign in
          </Link>{" "}
          to use this feature.
        </p>
      </Section>
    </Layout>
  );
}
