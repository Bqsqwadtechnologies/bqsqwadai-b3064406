import { Link } from "@tanstack/react-router";
import logo from "@/assets/bq-logo.png";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "h-16 w-16 sm:h-20 sm:w-20",
  md: "h-28 w-28 sm:h-32 sm:w-32",
  lg: "h-40 w-40 sm:h-56 sm:w-56 md:h-64 md:w-64",
  xl: "h-56 w-56 sm:h-72 sm:w-72",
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
