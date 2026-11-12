import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Layout } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { features, plans, faqs } from "@/lib/site-data";
import { canonical, publicPageMeta, SITE_URL } from "@/lib/seo";
import heroBg from "@/assets/hero-bg.jpg";

const TITLE = "BQ Sqwad AI — Your AI for Life, Business and Church";
const DESCRIPTION = "Chat, talk, create and work smarter with BQ Sqwad AI. Explore AI chat, voice, creative tools, Business AI and Church Studio in one place.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: publicPageMeta({ title: TITLE, description: DESCRIPTION, path: "/" }),
    links: [canonical("/"), { rel: "preload", as: "image", href: heroBg, fetchPriority: "high" }],
    scripts: [{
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
    }],
  }),
  component: Home,
});

function Home() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) void navigate({ to: "/chat", replace: true });
  }, [navigate, user, loading]);

  if (user) return null;

  return (
    <Layout>
      <div className="min-h-screen bg-white text-slate-900">
        <section className="relative isolate overflow-hidden border-b border-slate-200 bg-gradient-to-br from-white via-blue-50 to-white">
          <div className="pointer-events-none absolute -right-28 -top-28 -z-10 h-96 w-96 rounded-full bg-blue-200/50 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-40 -left-24 -z-10 h-96 w-96 rounded-full bg-sky-100 blur-3xl" />
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.1fr_0.9fr] lg:py-28">
            <div className="max-w-2xl">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-blue-700 shadow-sm">
                <Sparkles className="size-4" /> BQ Sqwad Technologies
              </div>
              <h1 className="text-4xl font-black leading-[1.08] tracking-tight text-slate-950 sm:text-6xl">
                One AI. More ways to <span className="text-blue-700">move forward.</span>
              </h1>
              <p className="mt-6 max-w-xl text-base leading-8 text-slate-600 sm:text-lg">
                Think, learn, create and get things done with BQ Sqwad AI. Chat naturally, use voice, explore creative tools, support your business and power your church production.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild variant="hero" size="xl" className="min-h-12 bg-blue-700 text-white hover:bg-blue-800"><Link to="/signup">Create Free Account</Link></Button>
                <Button asChild size="xl" variant="outline" className="min-h-12 border-slate-300 bg-white text-slate-800 hover:bg-slate-50">
                  <Link to="/pricing">Explore plans <ArrowRight className="ml-2 size-4" /></Link>
                </Button>
              </div>
              <p className="mt-5 text-sm text-slate-500">Already have an account? <Link to="/login" className="font-semibold text-blue-700 underline-offset-4 hover:underline">Sign in</Link></p>
              <div className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-slate-600">
                <span className="inline-flex items-center gap-2"><Check className="size-4 text-blue-700" /> Start with a free account</span>
                <span className="inline-flex items-center gap-2"><Check className="size-4 text-blue-700" /> Use across your devices</span>
              </div>
            </div>
            <div className="relative mx-auto flex w-full max-w-lg items-center justify-center">
              <div className="absolute inset-8 rounded-[2.5rem] bg-blue-200/60 blur-3xl" />
              <div className="relative w-full rounded-[2rem] border border-blue-100 bg-white p-7 shadow-[0_30px_90px_-35px_rgba(30,64,175,0.35)] sm:p-10">
                <div className="flex items-center justify-between border-b border-slate-100 pb-5">
                  <div><p className="text-sm font-bold text-slate-900">Your AI workspace</p><p className="mt-1 text-xs text-slate-500">A smarter way to get things done</p></div>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">BQ SQWAD AI</span>
                </div>
                <LogoMark size="xl" className="mx-auto my-7 h-36 w-36 sm:h-44 sm:w-44" />
                <div className="grid grid-cols-2 gap-3">
                  {["AI chat", "Voice", "Create", "Business AI"].map((item) => <div key={item} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-4 text-center text-sm font-semibold text-slate-700">{item}</div>)}
                </div>
                <p className="mt-5 text-center text-xs leading-5 text-slate-500">One connected experience for ideas, conversations and everyday work.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Explore what you can do</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">More than a chat assistant</h2>
            <p className="mt-4 text-base leading-7 text-slate-600">A collection of practical AI experiences designed to help you think clearly, communicate and create.</p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.slice(0, 12).map(({ icon: Icon, title, description }) => (
              <article key={title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md">
                <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="size-5" /></div>
                <h3 className="text-base font-bold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-3">
            <article className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"><p className="text-xs font-bold uppercase tracking-widest text-blue-700">For everyday life</p><h3 className="mt-3 text-xl font-bold text-slate-950">Your personal AI assistant</h3><p className="mt-3 text-sm leading-7 text-slate-600">Get help with questions, learning, writing, planning, translation and voice conversations.</p><Link to="/features" className="mt-5 inline-flex font-semibold text-blue-700 hover:underline">Explore features <ArrowRight className="ml-2 size-4" /></Link></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"><p className="text-xs font-bold uppercase tracking-widest text-blue-700">For teams</p><h3 className="mt-3 text-xl font-bold text-slate-950">Business AI that supports customers</h3><p className="mt-3 text-sm leading-7 text-slate-600">Build an assistant around your business information and support customer conversations across connected channels.</p><Link to="/business" className="mt-5 inline-flex font-semibold text-blue-700 hover:underline">Discover Business AI <ArrowRight className="ml-2 size-4" /></Link></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"><p className="text-xs font-bold uppercase tracking-widest text-blue-700">For churches</p><h3 className="mt-3 text-xl font-bold text-slate-950">Church Studio</h3><p className="mt-3 text-sm leading-7 text-slate-600">Tools to support service production with captions, Bible verses, lower thirds and service running orders.</p><Link to="/organization" className="mt-5 inline-flex font-semibold text-blue-700 hover:underline">Explore organization tools <ArrowRight className="ml-2 size-4" /></Link></article>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto max-w-2xl text-center"><p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Plans and pricing</p><h2 className="mt-3 text-3xl font-extrabold text-slate-950 sm:text-4xl">Start free. Choose what fits.</h2><p className="mt-4 text-slate-600">Review the available plans and credit options before you buy.</p></div>
          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {plans.map((plan) => <article key={plan.name} className={`rounded-2xl border p-7 ${plan.featured ? "border-blue-500 bg-blue-50 shadow-lg shadow-blue-100" : "border-slate-200 bg-white shadow-sm"}`}>
              <h3 className="text-lg font-bold text-slate-950">{plan.name}</h3><p className="mt-2 text-sm text-slate-600">{plan.description}</p>
              <p className="mt-6 text-4xl font-black text-slate-950">{plan.price}<span className="ml-2 text-sm font-medium text-slate-500">{plan.period}</span></p>
              <ul className="mt-6 space-y-3">{plan.features.map((item) => <li key={item} className="flex gap-2 text-sm text-slate-700"><Check className="size-4 shrink-0 text-blue-700" />{item}</li>)}</ul>
              <Button asChild className="mt-8 w-full bg-blue-700 text-white hover:bg-blue-800"><Link to="/pricing">{plan.cta}</Link></Button>
            </article>)}
          </div>
          <p className="mt-5 text-center text-xs text-slate-500">Displayed plan summaries are introductory. Confirm current prices and included usage on the pricing page.</p>
        </section>

        <section className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8">
            <div className="text-center"><p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Frequently asked questions</p><h2 className="mt-3 text-3xl font-extrabold text-slate-950">Good to know</h2></div>
            <Accordion type="single" collapsible className="mt-8 rounded-2xl border border-slate-200 bg-white px-5">
              {faqs.map((faq, index) => <AccordionItem key={faq.q} value={`faq-${index}`}><AccordionTrigger className="text-left font-semibold text-slate-900 hover:text-blue-700">{faq.q}</AccordionTrigger><AccordionContent className="leading-7 text-slate-600">{faq.a}</AccordionContent></AccordionItem>)}
            </Accordion>
          </div>
        </section>

        <section className="bg-white px-5 py-16 text-center sm:py-20">
          <LogoMark size="md" className="mx-auto" />
          <h2 className="mt-5 text-3xl font-extrabold text-slate-950">Ready to get started?</h2>
          <p className="mx-auto mt-3 max-w-xl text-slate-600">Create your BQ Sqwad AI account and explore the tools available to you.</p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row"><Button asChild variant="hero" size="xl" className="bg-blue-700 text-white hover:bg-blue-800"><Link to="/signup">Create Free Account</Link></Button><Button asChild size="xl" variant="outline" className="border-slate-300 bg-white text-slate-800"><Link to="/login">Sign in</Link></Button></div>
        </section>
      </div>
    </Layout>
  );
}
