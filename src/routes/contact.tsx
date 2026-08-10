import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Github, Instagram, Linkedin, Mail, Twitter, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { submitContactMessage } from "@/lib/contact.functions";
import { EnterpriseQuoteForm } from "@/components/business/EnterpriseQuoteForm";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Contact the BQ Sqwad AI team for product support, billing questions, partnerships or business and enterprise plans.",
      },
      { property: "og:title", content: "Contact BQ Sqwad AI" },
      { property: "og:description", content: "Reach the BQ Sqwad AI team." },
      { property: "og:url", content: "https://bqsqwadai.com/contact" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/contact" }],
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
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setSending(true);
    setError(null);
    try {
      await submitContactMessage({
        data: {
          name: String(fd.get("name") ?? ""),
          email: String(fd.get("email") ?? ""),
          subject: String(fd.get("subject") ?? ""),
          message: String(fd.get("message") ?? ""),
        },
      });
      setSent(true);
      form.reset();
    } catch {
      setError("We couldn't send that just now — please email hello@bqsqwadai.com instead.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Layout>
      <PageHeader
        eyebrow="Contact"
        title="Let's talk"
        description="Questions, feedback or business enquiries — we usually reply within one business day."
      />
      <Section>
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <form className="panel space-y-5 p-7 sm:p-9" onSubmit={handleSubmit}>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" required placeholder="Your name" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  required
                  placeholder="you@example.com"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subject">Subject</Label>
              <Input id="subject" name="subject" placeholder="How can we help?" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="message">Message</Label>
              <Textarea
                id="message"
                name="message"
                required
                rows={6}
                placeholder="Tell us more..."
              />
            </div>
            <Button type="submit" variant="hero" size="lg" className="w-full" disabled={sending}>
              {sending ? "Sending..." : "Send message"}
            </Button>
            {error && <p className="text-center text-sm text-destructive">{error}</p>}
            {sent && (
              <p className="text-center text-sm text-neon">
                Thanks — your message has been received. We'll be in touch shortly.
              </p>
            )}
          </form>

          <div className="space-y-6">
            <div className="panel p-7">
              <Mail className="mb-4 size-5 text-neon" />
              <h2 className="text-sm font-semibold">Email us</h2>
              <a
                href="mailto:hello@bqsqwadai.com"
                className="mt-1 block text-sm text-muted-foreground transition-colors hover:text-neon"
              >
                hello@bqsqwadai.com
              </a>
              <p className="mt-2 text-xs text-muted-foreground">
                Official contact for support, bug reports, business enquiries, enterprise sales,
                partnerships, billing and general questions.
              </p>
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
      <Section>
        <div className="mb-6 text-center">
          <h2 className="text-2xl font-semibold sm:text-3xl">Request Enterprise Quote</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Tell us about your organization and our Enterprise Team will follow up with a tailored
            plan.
          </p>
        </div>
        <div className="mx-auto max-w-2xl">
          <EnterpriseQuoteForm />
        </div>
      </Section>
    </Layout>
  );
}
