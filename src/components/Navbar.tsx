import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { LayoutDashboard, LogOut, Menu, Shield, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoLink } from "@/components/Logo";
import { AppMenu } from "@/components/AppMenu";
import { useAuth } from "@/lib/auth-context";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";

const links = [
  { to: "/", label: "Home" },
  { to: "/chat", label: "AI Chat" },
  { to: "/teams", label: "Teams" },
  { to: "/camera", label: "Live Camera" },
  { to: "/voice", label: "Live Voice" },
  { to: "/translator", label: "Translator" },
  { to: "/learning", label: "Learning" },
  { to: "/about", label: "About" },
  { to: "/features", label: "Features" },
  { to: "/pricing", label: "Pricing" },
  { to: "/help", label: "Help & Support" },
  { to: "/business", label: "Business Plan" },
  { to: "/organization", label: "Organization" },
] as const;

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { user, profile, loading, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    setOpen(false);
    await signOut();
    await navigate({ to: "/login", replace: true });
  };

  return (
    <header className="sticky top-0 z-50 border-b border-border/70 bg-background/85 shadow-[0_8px_30px_-24px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
      <nav className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between px-4 sm:px-6">
        <LogoLink />

        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              activeOptions={{ exact: l.to === "/" }}
              activeProps={{ className: "text-foreground" }}
              inactiveProps={{ className: "text-muted-foreground" }}
              className="rounded-lg px-3 py-2 text-sm transition-colors hover:text-neon"
            >
              {l.label}
            </Link>
          ))}
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {loading ? (
            <div className="h-8 w-32 animate-pulse rounded-lg bg-muted/40" />
          ) : user ? (
            <>
              <NotificationCenter />
              {isAdmin && (
                <Button asChild variant="ghost" size="sm">
                  <Link to="/admin">
                    <Shield className="mr-2 size-4" />
                    Admin
                  </Link>
                </Button>
              )}
              <Button asChild variant="ghost" size="sm">
                <Link to="/dashboard">
                  <LayoutDashboard className="mr-2 size-4" />
                  {profile?.fullName?.split(" ")[0] || "Dashboard"}
                </Link>
              </Button>
              <Button variant="silver" size="sm" onClick={handleSignOut}>
                <LogOut className="mr-2 size-4" />
                Sign out
              </Button>
              <AppMenu />
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link to="/login">Log in</Link>
              </Button>
              <Button asChild variant="hero" size="sm">
                <Link to="/signup">Get Started</Link>
              </Button>
            </>
          )}
        </div>

        <button
          className="rounded-xl border border-border/70 bg-card/70 p-2.5 text-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5 md:hidden"
          aria-label="Toggle menu"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </nav>

      {open && (
        <div className="animate-rise border-t border-border/70 bg-background/95 px-4 pb-5 shadow-xl backdrop-blur-2xl md:hidden">
          <div className="flex flex-col py-2">
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
              >
                {l.label}
              </Link>
            ))}
          </div>
          <div className="flex flex-col gap-2">
            {user ? (
              <>
                {isAdmin && (
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/admin" onClick={() => setOpen(false)}>
                      Admin dashboard
                    </Link>
                  </Button>
                )}
                <Button asChild variant="hero" size="sm">
                  <Link to="/dashboard" onClick={() => setOpen(false)}>
                    Dashboard
                  </Link>
                </Button>
                <Button asChild variant="silver" size="sm">
                  <Link to="/settings" onClick={() => setOpen(false)}>
                    Settings
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" onClick={handleSignOut}>
                  Sign out
                </Button>
              </>
            ) : (
              <div className="flex gap-2">
                <Button asChild variant="silver" size="sm" className="flex-1">
                  <Link to="/login" onClick={() => setOpen(false)}>
                    Log in
                  </Link>
                </Button>
                <Button asChild variant="hero" size="sm" className="flex-1">
                  <Link to="/signup" onClick={() => setOpen(false)}>
                    Get Started
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
