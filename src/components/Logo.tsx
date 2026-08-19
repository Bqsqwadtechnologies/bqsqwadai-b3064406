import { Link } from "@tanstack/react-router";
import logo from "@/assets/bq-logo.png";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "h-12 w-12 sm:h-14 sm:w-14",
  md: "h-20 w-20 sm:h-24 sm:w-24",
  lg: "h-32 w-32 sm:h-40 sm:w-40 md:h-48 md:w-48",
  xl: "h-40 w-40 sm:h-56 sm:w-56",
};

export function LogoMark({
  size = "md",
  className,
}: {
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <img
      src={logo}
      alt="BQ Sqwad AI logo"
      width={384}
      height={384}
      decoding="async"
      fetchPriority={size === "lg" || size === "xl" ? "high" : "low"}
      className={cn("glow-logo shrink-0 object-contain", sizes[size], className)}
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
    <Link to="/" className={cn("flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      {showText && (
        <span className="font-display text-base font-bold tracking-tight sm:text-lg">
          BQ <span className="text-gradient">Sqwad AI</span>
        </span>
      )}
    </Link>
  );
}
