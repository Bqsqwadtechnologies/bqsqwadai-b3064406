import logo from "@/assets/bq-logo.png";
import { Suspense, type ReactNode } from "react";

/**
 * Wraps code-split (lazy) feature panels. Keeping heavy features out of the
 * initial bundle makes first load and navigation much faster; the fallback
 * matches the app's existing spinner so nothing looks different.
 */
export function LazyPanel({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <img src={logo} alt="Loading BQ Sqwad AI" className="size-14 animate-pulse object-contain" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
