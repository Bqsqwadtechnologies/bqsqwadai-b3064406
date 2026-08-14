import type { ReactNode } from "react";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";

export interface LegalSection {
  h: string;
  body: ReactNode;
}

/**
 * Shared shell for the public legal/support pages so every one of them has the
 * same header, "Last updated" stamp and mobile-friendly reading column.
 */
export function LegalPage({
  title,
  description,
  updated,
  sections,
  children,
}: {
  title: string;
  description: string;
  updated: string;
  sections: LegalSection[];
  children?: ReactNode;
}) {
  return (
    <Layout>
      <PageHeader eyebrow="Legal" title={title} description={description} />
      <Section>
        <div className="panel mx-auto max-w-3xl space-y-10 p-6 sm:p-12">
          <div className="space-y-1 text-xs text-muted-foreground">
            <p>Last updated: {updated}</p>
            <p>BQ Sqwad AI — operated by BQ Sqwad Technologies (bqsqwadai.com)</p>
          </div>
          {children}
          {sections.map((s) => (
            <div key={s.h}>
              <h2 className="text-base font-semibold">{s.h}</h2>
              <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Questions about this page? Email{" "}
            <a href="mailto:hello@bqsqwadai.com" className="text-neon hover:underline">
              hello@bqsqwadai.com
            </a>
            .
          </p>
        </div>
      </Section>
    </Layout>
  );
}