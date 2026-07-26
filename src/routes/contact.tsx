import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Github, Instagram, Linkedin, Mail, Twitter, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — BQ Sqwad AI" },
      {
        name: "description",
        content: "Get in touch with the BQ Sqwad AI team for support, partnerships or business plans.",
      },
      { property: "og:title", content: "Contact — BQ Sqwad AI" },
      { property: "og:description", content: "Reach the BQ Sqwad AI team." },
    ],
  }),
  component: Contact,
});

const socials = [
  { icon: Twitter, label: "X" },
  { icon: Instagram, label: "Instagram" },
  { icon: Linkedin, label: "LinkedIn" },
  { icon: Youtube, label: "YouTube" },
  { icon: Github, label: "GitHub" },
];

function Contact() {
  const [sent, setSent] = useState(false);

  return (
    <Layout>
      <PageHeader
        eyebrow="Contact"
        title="Let's talk"
        description="Questions, feedback or business enquiries — we usually reply within one business day."
      />
      <Section>
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <form
            className="panel space-y-5 p-7 sm:p-9"
            onSubmit={(e) => {
              e.preventDefault();
              setSent(true);
            }}
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" required placeholder="Your name" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" required placeholder="you@example.com" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subject">Subject</Label>
              <Input id="subject" placeholder="How can we help?" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="message">Message</Label>
              <Textarea id="message" required rows={6} placeholder="Tell us more..." />
            </div>
            <Button type="submit" variant="hero" size="lg" className="w-full">
              Send message
            </Button>
            {sent && (
              <p className="text-center text-sm text-neon">
                Thanks — your message has been queued. We'll be in touch shortly.
              </p>
            )}
          </form>

          <div className="space-y-6">
            <div className="panel p-7">
              <Mail className="mb-4 size-5 text-neon" />
              <h2 className="text-sm font-semibold">Email us</h2>
              <a
                href="mailto:hello@bqsqwad.ai"
                className="mt-1 block text-sm text-muted-foreground transition-colors hover:text-neon"
              >
                hello@bqsqwad.ai
              </a>
              <a
                href="mailto:support@bqsqwad.ai"
                className="mt-1 block text-sm text-muted-foreground transition-colors hover:text-neon"
              >
                support@bqsqwad.ai
              </a>
            </div>
            <div className="panel p-7">
              <h2 className="text-sm font-semibold">Follow us</h2>
              <div className="mt-4 flex flex-wrap gap-3">
                {socials.map(({ icon: Icon, label }) => (
                  <a
                    key={label}
                    href="#"
                    aria-label={label}
                    className="rounded-full border border-border p-2.5 text-muted-foreground transition-all hover:border-neon/60 hover:text-neon"
                  >
                    <Icon className="size-4" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Section>
    </Layout>
  );
}