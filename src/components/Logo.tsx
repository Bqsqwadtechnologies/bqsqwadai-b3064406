import { Link } from "@tanstack/react-router";
import logo from "@/assets/bq-logo.png";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "h-8 w-8 sm:h-9 sm:w-9",
  md: "h-10 w-10 sm:h-12 sm:w-12",
  lg: "h-16 w-16 sm:h-20 sm:w-20 md:h-24 md:w-24",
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
}: {
  showText?: boolean;
  size?: keyof typeof sizes;
}) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <LogoMark size={size} />
      {showText && (
        <span className="font-display text-base font-bold tracking-tight sm:text-lg">
          BQ <span className="text-gradient">Sqwad AI</span>
        </span>
      )}
    </Link>
  );
}
