import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/AuthShell";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Log in — BQ Sqwad AI" },
      { name: "description", content: "Log in to your BQ Sqwad AI account and continue where you left off." },
      { property: "og:title", content: "Log in — BQ Sqwad AI" },
      { property: "og:description", content: "Access your personal AI companion." },
    ],
  }),
  component: Login,
});

function Login() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to continue with your AI."
      footer={
        <>
          No account yet?{" "}
          <Link to="/signup" className="text-neon hover:underline">
            Create one free
          </Link>
        </>
      }
    >
      <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" placeholder="you@example.com" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" placeholder="••••••••" />
        </div>
        <Button asChild variant="hero" size="lg" className="w-full">
          <Link to="/dashboard">Log in</Link>
        </Button>
      </form>
    </AuthShell>
  );
}