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

import { PublicOverview } from "@/components/PublicOverview";

const TITLE = "BQ Sqwad AI — Nigerian AI Assistant for Life, Business and Church";
const DESCRIPTION =
  "BQ Sqwad AI is a Nigerian AI assistant: chat, voice and web search, Business AI for WhatsApp customer replies, and an AI church live-stream studio.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: publicPageMeta({
      title: TITLE,
      description: DESCRIPTION,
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
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  // Signed-in members go straight to chat; visitors and search engines see the overview.
  useEffect(() => {
    if (!loading && user) void navigate({ to: "/chat", replace: true });
  }, [navigate, user, loading]);

  if (user) return null;

  return (
    <Layout>
      <PublicOverview
        eyebrow="Made in Nigeria · BQ Sqwad Technologies"
        title="BQ Sqwad AI — your AI assistant for life, business and church"
        description="BQ Sqwad AI is a Nigerian AI assistant. Chat, talk by voice, search the web and create images and videos — plus Business AI that answers your customers on WhatsApp, and a church studio that runs your live service."
        items={[
          { h: "AI chat and voice", p: "Ask anything, talk naturally by voice, upload photos and get answers with live web search. Free daily use when you sign up." },
          { h: "Business AI", p: "An AI assistant trained on your business that replies to customers on WhatsApp, Telegram, Instagram and your website, day and night." },
          { h: "Church live-stream studio", p: "AI runs your service production: live captions, Bible verses on screen, lower-thirds and the running order — pay only for what you use." },
          { h: "Create and learn", p: "Generate images, videos and animations, translate languages, and learn new subjects with an AI tutor." },
        ]}
        note="Sign up free to start. Pay with Paystack only when you need more."
        primary={{ to: "/chat", label: "Start chatting" }}
      />
    </Layout>
  );
}
