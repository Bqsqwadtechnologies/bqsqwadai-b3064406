import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { TransparentLogo } from "@/components/TransparentLogo";
import { SeasonalCap } from "@/components/seasonal/SeasonalCap";

/** Rendered pixel size per brand scale. Kept in step with the canvas inline size. */
const sizes = {
  sm: 40,
  md: 80,
  lg: 112,
  xl: 144,
};

export function LogoMark({
  size = "md",
  px,
  className,
}: {
  size?: keyof typeof sizes;
  px?: number;
  className?: string;
}) {
  const dimension = px ?? sizes[size];
  return (
    <TransparentLogo
      width={dimension}
      height={dimension}
      className={cn("glow-logo shrink-0 object-contain", className)}
    />
  );
}

export function LogoLink({
  showText = true,
  size = "sm",
  className,
}: {
  showText?: boolean;
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <Link
      to="/"
      aria-label="BQ Sqwad AI home"
      className={cn("flex items-center gap-2.5", className)}
    >
      <LogoMark size={size} />
      {showText && (
        <SeasonalCap size={20}>
          <span className="whitespace-nowrap font-display text-base font-bold tracking-tight text-foreground sm:text-lg">
            BQ Sqwad AI
          </span>
        </SeasonalCap>
      )}
    </Link>
  );
}
