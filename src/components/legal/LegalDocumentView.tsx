/**
 * Public renderer for one backend-stored legal document.
 *
 * Same reading column, header and "last updated" stamp as before, plus an
 * "On this page" index so every section has a direct deep link
 * (e.g. /privacy-policy#retention).
 */
import type { ReactNode } from "react";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { LegalMarkup } from "@/components/legal/LegalMarkup";
import type { LegalDocument } from "@/lib/legal-content";

export function LegalDocumentView({
  doc,
  children,
}: {
  doc: LegalDocument;
  children?: ReactNode;
}) {
  return (
    <Layout>
      <PageHeader eyebrow="Legal" title={doc.title} description={doc.description} />
      <Section>
        <div className="panel mx-auto max-w-3xl space-y-10 p-6 sm:p-12">
          <div className="space-y-1 text-xs text-muted-foreground">
            <p>Last updated: {doc.updated}</p>
            <p>BQ Sqwad AI — operated by BQ Sqwad Technologies (bqsqwadai.com)</p>
          </div>

          {doc.sections.length > 1 && (
            <nav
              aria-label="On this page"
              className="rounded-xl border border-border/60 bg-surface/40 p-4"
            >
              <p className="text-[10px] font-bold tracking-widest text-muted-foreground uppercase">
                On this page
              </p>
              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {doc.sections.map((s, i) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="text-xs text-muted-foreground transition-colors hover:text-neon"
                    >
                      {i + 1}. {s.heading}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {children}

          {doc.sections.map((s) => (
            <div key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="text-base font-semibold">{s.heading}</h2>
              <div className="mt-2">
                <LegalMarkup body={s.body} />
              </div>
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
