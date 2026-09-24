# Website completion plan — BQ Sqwad AI

Website only. No Android files touched. Delivered in 5 stages, each built, checked in the browser, and reported before the next.

## Stage 1 — Pricing & credits fully admin-controlled
- Audit and remove every hardcoded price, credit pack, plan tier and cost (pricing.ts defaults, page copy, checkout, dashboard, business/organization plans).
- One admin "Pricing & Credits" area (extending the existing admin, no duplicate): plans (name, price, billing interval, features, credits, status, order), credit packages, per-feature credit costs, token rates, generation costs.
- Minimum allowed value for every credit cost = 0.00000 (5-decimal precision, 0 = free).
- Pricing page, checkout, credits page, dashboard and business/organization upgrade screens read only from this source. When nothing is configured, pages show "Pricing not yet available" — never an invented price.

## Stage 2 — Tavily web search, admin-priced
- Tavily is already the search provider (secret TAVILY_API_KEY present). Add "Web search (Tavily)" as a cost item in the admin panel, charged per request on the server.
- Wire search into: main chat (real-time answers), research/Agent Lab, Business AI assistant, Organization AI assistant, TruthGuard. Sources shown as citations.
- If credits are short, the search tool is disabled with a clear message; failures are reported honestly.

## Stage 3 — Organization AI completion
- New organizations get the admin-selected default plan so owners aren't locked out; admin can assign/change plans.
- Admin screens for organization plans and token pricing reachable from the menu.
- Verify end to end: create org → plan assigned → projects, tasks, knowledge, analytics, assistant all work.
- Link Organization AI from Business dashboard.

## Stage 4 — Business dashboard redesign + remaining business features
- Enterprise layout: left section nav (Overview, Inbox, Leads/CRM, Assistants, Knowledge, Automations, Catalogue & Orders, Broadcasts & Templates, Content calendar, Channels, Team, Analytics, Settings/Billing).
- Wire the already-written server operations (inbox tags/notes/assign/snooze/pause AI/draft replies, lead pipeline, automation history + retry, catalogue, templates, opt-in broadcasts, content calendar) into these screens.
- Channels without real credentials show "Not connected" honestly.

## Stage 5 — Site-wide polish + app-parity features
- Consistent spacing, type scale, buttons and cards; fix mobile/tablet layouts on every page.
- Chat: working Stop, retry, regenerate, edit, copy, read aloud; long paste becomes an attachment; memory and prompt library screens.

## Technical notes
- Costs stored as numbers with 5-decimal precision in Firestore config; server validates `>= 0`; charges computed server-side only.
- Existing auth, payments (Paystack), SSR and data stay as they are.

## Open item
- This is a very large job; each stage will take several messages and credits. I'll start with Stage 1 unless you want a different order.
