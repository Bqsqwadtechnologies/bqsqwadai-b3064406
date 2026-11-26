import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/docs/business-ai/integration")({
  component: BusinessAiIntegrationGuide,
});

function BusinessAiIntegrationGuide() {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 px-6 py-10">
      <header className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">BQ Sqwad AI · Business Studio</p>
        <h1 className="text-3xl font-semibold tracking-tight">Business AI integration guide</h1>
        <p className="max-w-2xl text-muted-foreground">
          We connect our business systems, channels, knowledge and workflows. Integrations are enabled only when
          we have configured the provider, granted the required permissions and have the relevant verified plan access.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">1. Business AI capability groups</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <article className="rounded-xl border p-4"><h3 className="font-medium">Core</h3><p className="mt-2 text-sm text-muted-foreground">AI assistants, knowledge training, website chat widget, live conversation inbox and basic analytics.</p></article>
          <article className="rounded-xl border p-4"><h3 className="font-medium">Channels</h3><p className="mt-2 text-sm text-muted-foreground">Telegram, WhatsApp Business, Facebook Messenger, Instagram, business email, TikTok, YouTube, LinkedIn, X, Google Business Profile, Discord and SMS.</p></article>
          <article className="rounded-xl border p-4"><h3 className="font-medium">Business operations</h3><p className="mt-2 text-sm text-muted-foreground">API access, CRM integration, lead capture, appointment booking, analytics, AI voice and call assistants, workflow automation, document analysis, departments and team permissions.</p></article>
          <article className="rounded-xl border p-4"><h3 className="font-medium">Business center</h3><p className="mt-2 text-sm text-muted-foreground">Organised Knowledge Vault, FAQ knowledge base, business plan builder, business intelligence and health score, specialised agents and multi-agent orchestration.</p></article>
          <article className="rounded-xl border p-4"><h3 className="font-medium">Advanced Business AI</h3><p className="mt-2 text-sm text-muted-foreground">Multimodal assistant, unified cross-channel memory, resolution transparency, response A/B testing, human handoff, proactive outreach, industry modules, compliance modes, audit trail, usage forecasting, multi-channel deployment and brand voice.</p></article>
          <article className="rounded-xl border p-4"><h3 className="font-medium">Enterprise</h3><p className="mt-2 text-sm text-muted-foreground">White-label branding, custom training and model deployment, private cloud or on-premise deployment, zero-data-retention options, dedicated GPU infrastructure, enterprise security, custom integrations and dedicated support.</p></article>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">2. How we connect a provider</h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>We open Settings → Connectors and select the provider we want to connect.</li>
          <li>We complete the provider's official OAuth or authorization screen and verify requested scopes.</li>
          <li>We return to Business Studio and confirm the channel or integration is marked as connected.</li>
          <li>We execute the provider's connection test before enabling customer-facing automation.</li>
          <li>We disconnect the provider from Settings whenever access is no longer required.</li>
        </ol>
        <p className="text-sm text-muted-foreground">We never paste provider secrets into a chat or public page. We store credentials only through the server-side connection flow and grant the minimum scopes needed.</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">3. How we configure assistants and business knowledge</h2>
        <p className="text-sm text-muted-foreground">We create an assistant, assign its department and approved voice, then ingest the business documentation it is allowed to use. We keep source ownership and update timestamps clear. We review answers against our approved knowledge base before turning on automatic customer replies.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>We use the Knowledge Base and Knowledge Vault for approved company documents and FAQs.</li>
          <li>We use the website widget or connected messaging channels to receive customer inquiries.</li>
          <li>We use CRM and lead capture only with the verified fields and explicit consent our business requires.</li>
          <li>We configure appointment booking with our business calendar and availability rules.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">4. API access and webhooks</h2>
        <p className="text-sm text-muted-foreground">We use the API and webhook configuration exposed by our enabled Business plan. We keep credentials server-side, validate webhook signatures, reject replayed events, apply idempotency to writes and return only the minimum response data required by the caller. We rotate credentials whenever a team member or integration is removed.</p>
        <p className="text-sm text-muted-foreground">Provider availability, API scopes, quotas and webhook support depend on the provider and the live business configuration. We do not assume a channel is connected because it appears in the capability list.</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">5. Customer identity and sensitive information</h2>
        <p className="text-sm text-muted-foreground">Identity verification must happen on the business's own official provider page. We never ask customers to send passwords, PINs, OTPs, BVN, NIN, card details or identity-document images in chat. The verification handoff page displays one configured step and redirects to the official provider; BQ Sqwad AI does not collect those values there.</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">6. Human handoff, roles and audit</h2>
        <p className="text-sm text-muted-foreground">We assign clear owner, manager and agent responsibilities. We route low-confidence or sensitive conversations to a human manager, transfer the relevant conversation context, and record business actions in the available audit history. We review team permissions whenever membership changes.</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">7. Analytics and operations</h2>
        <p className="text-sm text-muted-foreground">We monitor conversation volume, response time, handoff rate, unresolved questions, channel health, webhook failures and usage forecasts. We investigate expired provider authorization and failed webhook deliveries before re-enabling automation.</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">8. Plan access and enterprise deployment</h2>
        <p className="text-sm text-muted-foreground">Feature access, assistant seats, team seats, storage, message limits, add-ons and channel quotas come from the live plan configuration. The guide does not override entitlements or publish prices. We contact Sales for custom integrations, private cloud, on-premise deployment or dedicated infrastructure.</p>
      </section>

      <footer className="border-t pt-5 text-sm text-muted-foreground">
        Need assistance? We open Business Studio and use the configured support channel for our workspace.
      </footer>
    </main>
  );
}
