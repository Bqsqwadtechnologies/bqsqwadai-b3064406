import { Suspense, type ReactNode } from "react";
import { TransparentLogo } from "@/components/TransparentLogo";

/** Shared lazy feature fallback using the same transparent BQ brand mark. */
export function LazyPanel({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <TransparentLogo width={56} height={56} alt="Loading BQ Sqwad AI" className="size-14 animate-pulse object-contain" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
