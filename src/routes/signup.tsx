import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/AuthShell";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Create your free account — BQ Sqwad AI" },
      {
        name: "description",
        content: "Create a free BQ Sqwad AI account and start your AI's very first day.",
      },
      { property: "og:title", content: "Create your free account — BQ Sqwad AI" },
      { property: "og:description", content: "Start your AI's very first day." },
    ],
  }),
  component: SignUp,
});

function SignUp() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="Today becomes your AI's birthday."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="text-neon hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input id="name" placeholder="Your name" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" placeholder="you@example.com" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" placeholder="At least 8 characters" />
        </div>
        <Button asChild variant="hero" size="lg" className="w-full">
          <Link to="/dashboard">Create Free Account</Link>
        </Button>
      </form>
    </AuthShell>
  );
}