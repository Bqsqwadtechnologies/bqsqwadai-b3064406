/**
 * BQ Sqwad AI Product Hub — one page that places all five products (General AI,
 * Business, Learning AI, Loneliness AI, Frontier Lab) with a short feature list
 * and a route into each workspace. Pricing lives on the pricing pages; this hub
 * only navigates.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Briefcase,
  Compass,
  FlaskConical,
  GraduationCap,
  Heart,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { PRODUCTS, type ProductId } from "@/lib/product-architecture";

const ICONS: Record<ProductId, LucideIcon> = {
  general: Sparkles,
  business: Briefcase,
  learning: GraduationCap,
  companion: Heart,
  frontier: FlaskConical,
  lifematters: Compass,
};

const ACCENT: Record<ProductId, string> = {
  general: "text-neon",
  business: "text-sky-400",
  learning: "text-yellow-400",
  companion: "text-pink-400",
  frontier: "text-violet-400",
  lifematters: "text-emerald-400",
};

export const Route = createFileRoute("/products")({
  head: () => ({
    meta: [
      { title: "BQ Sqwad AI Products — AI Agent, Business & Learning AI" },
      {
        name: "description",
        content:
          "Explore every BQ Sqwad AI product: General AI, Business, Learning AI, Loneliness AI and Frontier Lab. Every product runs on one shared credit balance; only Business AI has its own plans.",
      },
      { property: "og:title", content: "BQ Sqwad AI Products — AI Agent, Business & Learning AI" },
      {
        property: "og:description",
        content:
          "Five products, one account: General AI, Business, Learning AI, Loneliness AI and Frontier Lab.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bqsqwadai.com/products" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/products" }],
  }),
  component: ProductHub,
});

function ProductHub() {
  return (
    <Layout>
      <PageHeader
        eyebrow="Product Hub"
        title="Everything BQ Sqwad AI can be"
        description="Five products share one account, one credit balance and one login. Every product runs on your credits; only Business AI has its own monthly and yearly plans."
      />

      <Section>
        <div className="grid gap-5 md:grid-cols-2">
          {PRODUCTS.map((product) => {
            const Icon = ICONS[product.id];
            return (
              <article key={product.id} className="panel flex flex-col p-6">
                <div className="flex items-center gap-3">
                  <span className="rounded-2xl border border-border/60 p-2.5">
                    <Icon className={`size-5 ${ACCENT[product.id]}`} />
                  </span>
                  <h2 className="font-display text-xl font-bold">{product.name}</h2>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{product.tagline}</p>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-muted-foreground">
                  {product.sections.slice(0, 6).map((section) => (
                    <li key={section.id} className="flex gap-2">
                      <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-neon" />
                      <span>
                        <span className="text-foreground">{section.name}</span> — {section.blurb}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button asChild variant="hero" size="sm" className="h-11">
                    <Link to={product.to}>Open {product.name}</Link>
                  </Button>
                  <Button asChild variant="silver" size="sm" className="h-11">
                    <Link to={product.id === "business" ? "/subscribe" : "/credits"}>{product.id === "business" ? "See plans" : "Get credits"}</Link>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </Section>
    </Layout>
  );
}
