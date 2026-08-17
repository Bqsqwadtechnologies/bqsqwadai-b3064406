import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Section({
  id,
  eyebrow,
  title,
  description,
  children,
  className,
}: {
  id?: string;
  eyebrow?: string;
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24", className)}>
      {(eyebrow || title) && (
        <div className="mx-auto mb-12 max-w-2xl text-center">
          {eyebrow && (
            <span className="mb-3 inline-block text-xs tracking-[0.25em] text-neon uppercase">
              {eyebrow}
            </span>
          )}
          {title && <h2 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">{title}</h2>}
          {description && (
            <p className="mt-6 text-lg text-muted-foreground leading-relaxed sm:text-xl">{description}</p>
          )}
        </div>
      )}
      {children}
    </section>
  );
}
