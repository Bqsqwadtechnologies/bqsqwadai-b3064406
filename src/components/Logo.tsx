import { Link } from "@tanstack/react-router";
import logo from "@/assets/bq-logo.png";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "h-12 w-12 sm:h-14 sm:w-14",
  md: "h-16 w-16 sm:h-20 sm:w-20",
  lg: "h-24 w-24 sm:h-32 sm:w-32 md:h-36 md:w-36",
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
      fetchPriority={size === "lg" ? "high" : "low"}
      className={cn("glow-logo object-contain", sizes[size], className)}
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
