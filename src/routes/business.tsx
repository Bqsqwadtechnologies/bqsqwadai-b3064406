import { lazy, useCallback, useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Briefcase } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { LazyPanel } from "@/components/LazyPanel";
import { PublicOverview } from "@/components/PublicOverview";
import { canonical, publicPageMeta } from "@/lib/seo";

const BusinessConsole = lazy(() =>
  import("@/components/business/BusinessConsole").then((m) => ({ default: m.BusinessConsole })),
);
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { confirmBusinessPayment, getBusinessOverview } from "@/lib/business.functions";
import { DEFAULT_BUSINESS_PRICING } from "@/lib/business-catalog";

export const Route = createFileRoute("/business")({
  head: () => ({
    // Public overview for anonymous visitors; the console itself stays private.
    meta: publicPageMeta({
      title: "AI for Business — Assistants, Widgets & Channels | BQ Sqwad AI",
      description:
        "Deploy real AI assistants for your company: train them on your knowledge, embed a website chat widget, connect WhatsApp, Messenger, Instagram and Telegram, and track live conversations.",
      path: "/business",
    }),
    links: [canonical("/business")],
  }),
  component: BusinessPage,
});

type Overview = Awaited<ReturnType<typeof getBusinessOverview>>;

function BusinessPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const current = getFirebaseAuth().currentUser;
      const idToken = current ? await current.getIdToken() : undefined;
      setOverview(await getBusinessOverview({ data: idToken ? { idToken } : {} }));
    } catch {
      setOverview({ pricing: DEFAULT_BUSINESS_PRICING, access: null, isAdmin: false } as Overview);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    void load();
  }, [authLoading, load, user?.uid]);

  // Return leg from Paystack: verify server-side, then unlock.
  useEffect(() => {
    if (authLoading || !user) return;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") ?? params.get("trxref");
    if (!reference) return;
    void (async () => {
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) return;
        const result = await confirmBusinessPayment({
          data: { idToken: await current.getIdToken(), reference },
        });
        if (result.status === "completed") {
          toast.success("Payment confirmed — your Business Plan is active.");
        } else {
          toast.error("That payment did not complete. Nothing was charged to your plan.");
        }
        await load();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not verify that payment.");
      } finally {
        void navigate({ to: "/business", replace: true });
      }
    })();
  }, [authLoading, user, load, navigate]);

  const active = overview?.access?.active === true;

  // Premium-only: unsubscribed visitors always land on Subscription & Pricing.
  useEffect(() => {
    if (authLoading || loading) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("reference") || params.get("trxref")) return;
    // Signed-out visitors stay on the public overview below (indexable).
    if (!user) return;
    if (!active) void navigate({ to: "/subscribe", replace: true });
  }, [active, authLoading, loading, navigate, user]);

  if (!authLoading && !user) {
    return (
      <Layout>
        <PublicOverview
        eyebrow="AI for Business"
        title="AI built for how your business actually runs"
        description="A working AI assistant platform for companies, startups, banks, schools, hospitals, restaurants, hotels, agencies, churches, e-commerce and support teams."
        items={[
          { h: "Trained on your knowledge", p: "Upload documents and FAQs, or crawl your site, so the assistant answers with your own information." },
          { h: "Deploy anywhere", p: "Embed a website chat widget and connect WhatsApp, Messenger, Instagram and Telegram from one console." },
          { h: "Leads and conversations", p: "Capture leads and bookings, and follow live conversations in a shared inbox." },
          { h: "Enterprise controls", p: "Encrypted knowledge storage, role-based access, audit logs and admin approvals." },
        ]}
        note="Business plans are subscription-based. Create an account to start a trial, or contact the team for an enterprise quote."
        primary={{ to: "/contact", label: "Contact sales" }}
        />
      </Layout>
    );
  }

  return (
    <Layout>
      <Section
        eyebrow="Business Plan"
        title="AI built for how your business actually runs"
        description="A working AI assistant platform for companies, startups, banks, schools, hospitals, restaurants, hotels, agencies, churches, e-commerce and support teams — trained on your own knowledge, deployed to your website and messaging channels, with enterprise-grade controls."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="gap-1">
            <Briefcase className="size-3" /> Business tier
          </Badge>
          {active ? (
            <Badge variant="secondary">
              {overview?.access?.status === "trialing"
                ? "Free trial active"
                : "Subscription active"}
            </Badge>
          ) : (
            <Badge variant="secondary">Locked · subscription required</Badge>
          )}
        </div>
      </Section>

      {loading || authLoading ? (
        <Section className="pt-0">
          <div className="h-64 animate-pulse rounded-2xl border border-border/50 bg-card/40" />
        </Section>
      ) : active ? (
        <LazyPanel>
          <BusinessConsole onChanged={load} />
        </LazyPanel>
      ) : (
        <Section className="pt-0">
          <div className="panel p-6 text-sm text-muted-foreground">
            The Business Plan is a premium module. Taking you to Subscription &amp; Pricing…
          </div>
        </Section>
      )}
    </Layout>
  );
}
