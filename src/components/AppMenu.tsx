import { useState } from "react";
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
import { PasswordDialog } from "@/components/account/PasswordDialog";
import { VoiceDialog } from "@/components/account/VoiceDialog";
import { useAuth } from "@/lib/auth-context";

export const APP_VERSION = "1.0.0";

/** Three-dot overflow menu holding every secondary destination and setting. */
export function AppMenu() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="More options">
            <MoreVertical className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel>BQ Sqwad AI</DropdownMenuLabel>
          {user && (
            <>
              <DropdownMenuItem onSelect={() => setVoiceOpen(true)}>AI voice type</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setPasswordOpen(true)}>
                Password &amp; security
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/dashboard">Dashboard</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/profile">Profile</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/credits">Credits &amp; billing</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/business">Business plan</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/learning">Education plan</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/truthguard">TruthGuard AI</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem asChild>
            <Link to="/settings">All settings</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/translator">Audio translator</Link>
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
      <VoiceDialog open={voiceOpen} onOpenChange={setVoiceOpen} />
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </>
  );
}
