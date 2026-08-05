import { Loader2 } from "lucide-react";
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
          <Loader2 className="size-6 animate-spin text-neon" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
