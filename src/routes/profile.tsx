import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Layout, PageHeader } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { Section } from "@/components/sections/Section";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Profile — BQ Sqwad AI" },
      { name: "description", content: "Manage your BQ Sqwad AI account, permissions and memory settings." },
      { property: "og:title", content: "Profile — BQ Sqwad AI" },
      { property: "og:description", content: "Account, permissions and memory settings." },
    ],
  }),
  component: Profile,
});

const permissions = [
  { label: "Memory", hint: "Let your AI remember useful details." },
  { label: "Live camera", hint: "Allow real-time visual assistance." },
  { label: "Location", hint: "Enable smart navigation and context." },
  { label: "Calendar", hint: "Sync events for planning and reminders." },
];

function Profile() {
  return (
    <Layout>
      <PageHeader eyebrow="Profile" title="Your account" description="You are in control of what your AI knows." />
      <Section className="pt-12">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="panel flex flex-col items-center p-8 text-center">
            <LogoMark size="lg" className="animate-float" />
            <h2 className="mt-6 text-lg font-semibold">Alex Morgan</h2>
            <p className="text-sm text-muted-foreground">alex@example.com</p>
            <p className="mt-4 rounded-full border border-neon/40 px-3 py-1 text-xs text-neon">
              Free plan · AI is 1 day old
            </p>
            <Button asChild variant="hero" size="lg" className="mt-6 w-full">
              <Link to="/pricing">Upgrade to Premium</Link>
            </Button>
          </div>

          <div className="space-y-6">
            <div className="panel space-y-5 p-7">
              <h2 className="text-sm font-semibold">Account details</h2>
              <div className="space-y-2">
                <Label htmlFor="pname">Display name</Label>
                <Input id="pname" defaultValue="Alex Morgan" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pemail">Email</Label>
                <Input id="pemail" type="email" defaultValue="alex@example.com" />
              </div>
              <Button variant="silver" size="lg">
                Save changes
              </Button>
            </div>

            <div className="panel p-7">
              <h2 className="text-sm font-semibold">Permissions</h2>
              <div className="mt-4 divide-y divide-border">
                {permissions.map((p) => (
                  <div key={p.label} className="flex items-center justify-between gap-4 py-4">
                    <div>
                      <p className="text-sm font-medium">{p.label}</p>
                      <p className="text-xs text-muted-foreground">{p.hint}</p>
                    </div>
                    <Switch defaultChecked={p.label === "Memory"} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Section>
    </Layout>
  );
}