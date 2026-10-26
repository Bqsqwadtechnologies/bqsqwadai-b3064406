import { Link } from "@tanstack/react-router";
import { Github, Instagram, Linkedin, Twitter, Youtube } from "lucide-react";
import { LogoMark } from "@/components/Logo";

const nav = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/features", label: "Features" },
  { to: "/ai-assistant", label: "AI Assistant" },
  { to: "/ai-video-generator", label: "AI Video Generator" },
  { to: "/pricing", label: "Pricing" },
  { to: "/contact", label: "Contact" },
  { to: "/help", label: "Help & Troubleshooting" },
] as const;

/** Public legal & support pages (required for app-store listings). */
const legal = [
  { to: "/privacy-policy", label: "Privacy Policy" },
  { to: "/terms", label: "Terms of Service" },
  { to: "/delete-account", label: "Delete Account" },
  { to: "/refund-policy", label: "Refund Policy" },
  { to: "/community-guidelines", label: "Community Guidelines" },
  { to: "/ai-usage", label: "AI Usage Policy" },
  { to: "/copyright", label: "Copyright" },
] as const;

/** The five BQ Sqwad AI products, so every one is reachable from any page. */
const products = [
  { to: "/chat", label: "General AI" },
  { to: "/business", label: "Business" },
  { to: "/organization", label: "Organization AI" },
  { to: "/learning", label: "Learning AI" },
  { to: "/learn", label: "Explore subjects" },
  { to: "/companion", label: "Loneliness AI" },
  { to: "/frontier", label: "Frontier Lab (Experimental)" },
  { to: "/products", label: "Product Hub" },
] as const;

const socials = [
  { icon: Twitter, label: "X" },
  { icon: Instagram, label: "Instagram" },
  { icon: Linkedin, label: "LinkedIn" },
  { icon: Youtube, label: "YouTube" },
  { icon: Github, label: "GitHub" },
];

export function Footer() {
  return (
    <footer className="border-t border-border/60 bg-surface/40">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="flex flex-col items-center gap-6 text-center">
          <LogoMark size="md" className="animate-float" />
          <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            {nav.map((l) => (
              <Link
                key={l.label}
                to={l.to}
                className="text-sm text-muted-foreground transition-colors hover:text-neon"
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 border-t border-border/60 pt-5">
            {products.map((l) => (
              <Link
                key={l.label}
                to={l.to}
                className="text-xs text-muted-foreground transition-colors hover:text-neon"
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 border-t border-border/60 pt-5">
            {legal.map((l) => (
              <Link
                key={l.label}
                to={l.to}
                className="text-xs text-muted-foreground transition-colors hover:text-neon"
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="flex gap-3">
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
          <p className="text-sm text-muted-foreground">
            Support, business enquiries, enterprise sales, partnerships or billing help:{" "}
            <a href="mailto:hello@bqsqwadai.com" className="text-neon hover:underline">
              hello@bqsqwadai.com
            </a>
          </p>
          <div className="space-y-1 text-xs text-muted-foreground">
            <p>© 2026 BQ Sqwad AI. All Rights Reserved.</p>
            <p>Powered by BQ Sqwad Technologies.</p>
            <p className="text-silver">Building the Future with Artificial Intelligence.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
