import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { TransparentLogo } from "@/components/TransparentLogo";

const sizes = {
  sm: "h-10 w-10 sm:h-12 sm:w-12",
  md: "h-16 w-16 sm:h-20 sm:w-20",
  lg: "h-24 w-24 sm:h-28 sm:w-28",
  xl: "h-32 w-32 sm:h-36 sm:w-36",
};

export function LogoMark({ size = "md", className }: { size?: keyof typeof sizes; className?: string }) {
  return <TransparentLogo width={384} height={384} className={cn("glow-logo shrink-0 object-contain", sizes[size], className)} />;
}

export function LogoLink({ showText = true, size = "sm", className }: { showText?: boolean; size?: keyof typeof sizes; className?: string }) {
  return (
    <Link to="/" className={cn("flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      {showText && <span className="font-display text-base font-bold tracking-tight sm:text-lg">BQ <span className="text-gradient">Sqwad AI</span></span>}
    </Link>
  );
}
