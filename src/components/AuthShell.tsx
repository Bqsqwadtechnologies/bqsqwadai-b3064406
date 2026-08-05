import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { LogoMark } from "@/components/Logo";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-14">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_60%_at_50%_0%,color-mix(in_oklab,var(--primary)_30%,transparent),transparent)]" />
      <div className="animate-rise panel relative w-full max-w-md p-8 sm:p-10">
        <Link to="/" className="mx-auto block w-fit">
          <LogoMark size="md" className="mx-auto" />
        </Link>
        <h1 className="mt-6 text-center text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">{subtitle}</p>
        <div className="mt-8">{children}</div>
        <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>
      </div>
    </div>
  );
}
