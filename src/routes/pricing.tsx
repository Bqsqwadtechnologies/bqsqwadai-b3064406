import { createFileRoute } from "@tanstack/react-router";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { PricingGrid } from "@/components/sections/PricingGrid";
import { PremiumPlansGrid } from "@/components/sections/PremiumPlansGrid";
import { faqs } from "@/lib/site-data";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Pricing — BQ Sqwad AI" },
      {
        name: "description",
        content: "Free, Premium and Business plans for BQ Sqwad AI. Simple monthly pricing, cancel anytime.",
      },
      { property: "og:title", content: "Pricing — BQ Sqwad AI" },
      { property: "og:description", content: "Free, Premium and Business plans. Cancel anytime." },
    ],
  }),
  component: Pricing,
});

function Pricing() {
  return (
    <Layout>
      <PageHeader
        eyebrow="Pricing"
        title="Choose your plan"
        description="Start free. Upgrade when your AI becomes indispensable."
      />
      <Section>
        <PricingGrid />
      </Section>
      <Section
        title="Business & Educational subscriptions"
        className="pt-0"
      >
        <PremiumPlansGrid />
      </Section>
      <Section title="Questions about plans" className="pt-0">
        <Accordion type="single" collapsible className="mx-auto max-w-3xl">
          {faqs.map((f) => (
            <AccordionItem key={f.q} value={f.q} className="border-border/60">
              <AccordionTrigger className="text-left text-sm sm:text-base">{f.q}</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Section>
    </Layout>
  );
}