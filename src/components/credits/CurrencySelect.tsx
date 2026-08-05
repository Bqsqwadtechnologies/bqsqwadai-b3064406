import { Globe } from "lucide-react";
import { SUPPORTED_CURRENCIES, currencySymbol } from "@/lib/currency";
import { cn } from "@/lib/utils";

/** Lets the buyer pick the currency they want to be charged in. */
export function CurrencySelect({
  value,
  options,
  onChange,
  className,
}: {
  value: string;
  options: string[];
  onChange: (code: string) => void;
  className?: string;
}) {
  const list = SUPPORTED_CURRENCIES.filter((c) => options.includes(c.code));
  if (list.length < 2) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Globe className="size-3.5 text-neon" /> Currency
      </span>
      <div className="flex flex-wrap gap-1.5">
        {list.map((c) => (
          <button
            key={c.code}
            type="button"
            onClick={() => onChange(c.code)}
            aria-pressed={value === c.code}
            title={c.label}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
              value === c.code
                ? "border-neon/60 bg-neon/15 text-neon"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {currencySymbol(c.code)} {c.code}
          </button>
        ))}
      </div>
    </div>
  );
}
