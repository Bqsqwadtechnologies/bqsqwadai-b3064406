import { Link, useNavigate } from "@tanstack/react-router";
import { MoreVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth-context";

export const APP_VERSION = "1.0.0";

/** Three-dot overflow menu holding every secondary destination. */
export function AppMenu() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="More options">
          <MoreVertical className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>BQ Sqwad AI</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link to="/settings">Settings</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/about">About BQ Sqwad AI</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/features">Features</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/pricing">Pricing &amp; credits</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/contact">Help &amp; contact support</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/contact">Feedback / report a problem</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/privacy">Privacy policy</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/terms">Terms of service</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled>Version {APP_VERSION} · up to date</DropdownMenuItem>
        {user && (
          <DropdownMenuItem
            onSelect={async () => {
              await signOut();
              await navigate({ to: "/login", replace: true });
            }}
          >
            Sign out
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
