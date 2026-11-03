import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { TransparentLogo } from "@/components/TransparentLogo";

function Spinner({ className, alt = "Loading BQ Sqwad AI", style }: {
  className?: string;
  alt?: string;
  style?: CSSProperties;
}) {
  return (
    <span role="status" aria-label={alt} className="inline-flex shrink-0">
      <TransparentLogo width={24} height={24} alt="" className={cn("size-6 shrink-0 animate-pulse object-contain", className)} style={style} />
    </span>
  );
}

export { Spinner };
