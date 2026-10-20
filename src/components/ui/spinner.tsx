import type { ComponentProps } from "react";
import logo from "@/assets/bq-logo.png";

import { cn } from "@/lib/utils";

function Spinner({ className, ...props }: ComponentProps<"img">) {
  return (
    <img
      src={logo}
      alt="Loading BQ Sqwad AI"
      role="status"
      aria-label="Loading BQ Sqwad AI"
      className={cn("size-6 shrink-0 animate-pulse object-contain", className)}
      {...props}
    />
  );
}

export { Spinner };
