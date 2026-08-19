import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { Cake, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { SignupCta } from "@/components/SignupCta";
import { Layout } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { Section } from "@/components/sections/Section";
import { FeatureGrid } from "@/components/sections/FeatureGrid";
import { PricingGrid } from "@/components/sections/PricingGrid";
import { faqs, features, premiumFeatures, whyChoose } from "@/lib/site-data";
import { canonical, publicPageMeta, SITE_URL } from "@/lib/seo";
import heroBg from "@/assets/hero-bg.jpg";

const TITLE = "BQ Sqwad AI — The Ultimate Next-Gen AI Platform";
const DESCRIPTION =
  "BQ Sqwad AI — the AI that grows with you. A unified AI operating environment for chat, vision, agents, research, and creative animation.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: publicPageMeta({
      title: TITLE,
      path: "/",
    }),
    links: [
      canonical("/"),
      { rel: "preload", as: "image", href: heroBg, fetchPriority: "high" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebPage",
          "@id": `${SITE_URL}/#webpage`,
          url: `${SITE_URL}/`,
          name: TITLE,
          description: DESCRIPTION,
          isPartOf: { "@id": `${SITE_URL}/#website` },
          about: { "@id": `${SITE_URL}/#organization` },
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "BQ Sqwad AI",
          url: "https://bqsqwadai.com/",
          applicationCategory: "BusinessApplication",
          applicationSubCategory: "Personal AI assistant",
          operatingSystem: "Web",
          description:
            "BQ Sqwad AI is a personal AI assistant offering AI chat, voice conversations, an AI companion, an AI agent, AI video generation and creative tools.",
          publisher: { "@type": "Organization", name: "BQ Sqwad AI", url: "https://bqsqwadai.com" },
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Service",
          name: "BQ Sqwad AI assistant",
          serviceType: "AI personal assistant",
          description:
            "AI chat, voice conversations, live camera assistance, long-term memory, translation and creative generation in one personal assistant.",
          provider: { "@type": "Organization", name: "BQ Sqwad AI", url: "https://bqsqwadai.com" },
          url: "https://bqsqwadai.com/pricing",
          offers: [
            {
              "@type": "Offer",
              name: "Free",
              description: "Core AI chat, voice replies and AI Birthday at no cost.",
            },
            {
              "@type": "Offer",
              name: "Premium",
              description:
                "Credit-powered live camera, advanced memory, translation and creative generation.",
            },
            {
              "@type": "Offer",
              name: "Business",
              description:
                "Trainable business assistant with widget and channel deployment, inbox and lead tools.",
            },
          ],
        }),
      },
    ],
  }),
  component: Home,
});

function Home() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  // Always land in chat. Authenticated users land in their active workspace;
  // guests land in the public chat view.
  useEffect(() => {
    if (!loading) {
      void navigate({ to: "/chat", replace: true });
    }
  }, [loading, navigate]);

  return null;
}
